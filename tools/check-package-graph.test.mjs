import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { hostModules } from "./package-boundary-scan.mjs";
import * as scan from "./package-boundary-scan.mjs";
import { placeSources } from "./source-fixture.mjs";

const checker = fileURLToPath(
  new URL("./check-package-graph.mjs", import.meta.url),
);
const boundaries = () =>
  JSON.parse(
    readFileSync(
      new URL("../contracts/command/BOUNDARIES.json", import.meta.url),
    ),
  );
const card = (b, id) => b.cards.find((c) => c.id === id);

function run({ files, edit, partial = true, extra = [] }) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-graph-"));
  try {
    const args = [checker];
    const b = boundaries();
    if (edit) {
      edit(b);
      writeFileSync(join(dir, "BOUNDARIES.json"), JSON.stringify(b));
      args.push("--boundaries", join(dir, "BOUNDARIES.json"));
    }
    if (files) {
      placeSources(join(dir, "ts"), files, Array.isArray(b.cards) ? b.cards : boundaries().cards);
      if (!partial)
        for (const at of Object.values(scan.packageRoots({ ts: join(dir, "ts") })))
          mkdirSync(at, { recursive: true });
      args.push("--source", join(dir, "ts"));
      if (partial) args.push("--partial-source");
    }
    return spawnSync(process.execPath, [...args, ...extra], {
      encoding: "utf8",
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function refused(result, pattern) {
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stderr, pattern);
}

test("the real source tree passes the owner and package rules", () => {
  const result = run({});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /14 owners, 6 packages with the aggregate/);
});

test("an import into a higher tier fails when the owner edge is allowed", () => {
  refused(
    run({
      files: {
        "syntax/a.ts": 'import { x } from "../delta/b.js"; export { x };',
        "delta/b.ts": "export const x = 1;",
      },
      edit: (b) => (card(b, "delta").package = "peer"),
    }),
    /runtime package edge against the tier order: algebra -> peer/,
  );
});

test("an import into another package of the same tier fails", () => {
  refused(
    run({
      files: {
        "storage/a.ts":
          'import { x } from "./sqlite-statements.js"; export const y = x;',
        "storage/sqlite-statements.ts": "export const x = 1;",
      },
    }),
    /runtime package edge against the tier order: store -> store-sqlite \(storage\/a\.ts -> storage\/sqlite-statements\.ts\)/,
  );
});

test("a driver may import the main package of its own tier", () => {
  const result = run({
    files: {
      "storage/sqlite-statements.ts":
        'import { x } from "./a.js"; export const y = x;',
      "storage/a.ts": "export const x = 1;",
    },
  });
  assert.equal(result.status, 0, result.stderr);
});

test("a source file whose card declares no package fails", () => {
  refused(
    run({
      files: { "delta/a.ts": "export const x = 1;" },
      edit: (b) => delete card(b, "delta").package,
    }),
    /card delta declares no package/,
  );
});

test("a card with no package fails even when overrides cover all its files", () => {
  refused(
    run({
      files: { "storage/sqlite-store.ts": "export const x = 1;" },
      edit: (b) => delete card(b, "storage").package,
    }),
    /card storage declares no package/,
  );
});

test("an override whose package is not one known name fails", () => {
  for (const value of [["aggregate"], "aggregate", ["store-sqlite"]])
    refused(
      run({
        edit: (b) => (card(b, "storage").package_files[0].package = value),
      }),
      /invalid package files: storage/,
    );
});

test("--partial-source may not name the production source tree through a symlink", () => {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-graph-link-"));
  try {
    const link = join(dir, "src");
    symlinkSync(
      fileURLToPath(new URL("../implementations/ts", import.meta.url)),
      link,
    );
    const result = spawnSync(
      process.execPath,
      [checker, "--source", link, "--partial-source"],
      { encoding: "utf8" },
    );
    assert.notEqual(result.status, 0, result.stdout);
    assert.match(result.stderr, /--partial-source may not name the production source tree/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a local import specifier with a fragment or a query fails", () => {
  for (const specifier of [
    "../command/materialization-basis.js#/../../storage/store.js",
    "./store.js?x",
  ])
    refused(
      run({
        files: {
          "storage/audit-probe.ts": `import "${specifier}";`,
          "storage/store.ts": "export const x = 1;",
        },
      }),
      /unsupported local import specifier/,
    );
});

test("a local import specifier that a URL resolves elsewhere fails", () => {
  refused(
    run({
      files: {
        "storage/audit-probe.ts": 'import "./%73tore.js";',
        "storage/store.ts": "export const x = 1;",
      },
    }),
    /unsupported local import specifier/,
  );
});

test("--partial-source may not name the production source tree", () => {
  const result = spawnSync(
    process.execPath,
    [
      checker,
      "--source",
      fileURLToPath(new URL("../implementations/ts/", import.meta.url)),
      "--partial-source",
    ],
    { encoding: "utf8" },
  );
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stderr, /--partial-source may not name the production source tree/);
});

test("a card whose package is not one known name fails", () => {
  for (const value of [["command"], "commands", "aggregate"])
    refused(
      run({ edit: (b) => (card(b, "derivation").package = value) }),
      /invalid package: derivation/,
    );
});

test("a source file under no owner card fails", () => {
  refused(
    run({ files: { "mystery/a.ts": "export const x = 1;" } }),
    /undeclared owner: mystery/,
  );
});

test("a package override that matches no file fails on the real tree", () => {
  refused(
    run({
      edit: (b) =>
        card(b, "storage").package_files.push({
          file: "storage/missing.ts",
          package: "store-sqlite",
        }),
    }),
    /package override matches no file: storage storage\/missing\.ts/,
  );
});

test("an override in the card of another owner gives a file two packages and fails", () => {
  refused(
    run({
      files: { "syntax/a.ts": "export const x = 1;" },
      edit: (b) =>
        (card(b, "delta").package_files = [
          { file: "syntax/a.ts", package: "algebra" },
        ]),
    }),
    /syntax\/a\.ts: two packages \(owner syntax, override in card delta\)/,
  );
});

test("two overrides for one file on the same card fail", () => {
  refused(
    run({
      edit: (b) =>
        card(b, "storage").package_files.push({
          file: "storage/sqlite-store.ts",
          package: "store-sqlite",
        }),
    }),
    /storage\/sqlite-store\.ts: two packages \(owner storage, override in card storage\)/,
  );
});

test("an override that is not an exact normalized path fails", () => {
  for (const file of [
    "..",
    "storage/./sqlite-store.ts",
    "storage//sqlite-store.ts",
    "storage/no-such-dir/../sqlite-statements.ts",
    "./storage/sqlite-store.ts",
    "../src/storage/sqlite-store.ts",
  ])
    refused(
      run({
        edit: (b) =>
          card(b, "storage").package_files.push({
            file,
            package: "store-sqlite",
          }),
      }),
      /package override is not an exact path under src/,
    );
});

test("an override that matches no file fails under --source without --partial-source", () => {
  refused(
    run({
      files: { "delta/a.ts": "export const x = 1;" },
      partial: false,
    }),
    /package override matches no file: storage storage\/sqlite-statements\.ts/,
  );
});

test("an import type edge into a higher tier fails", () => {
  refused(
    run({
      files: {
        "syntax/a.ts":
          'import type { X } from "../delta/b.js"; export type Y = X;',
        "delta/b.ts": "export type X = number;",
      },
      edit: (b) => (card(b, "delta").package = "peer"),
    }),
    /type package edge against the tier order: algebra -> peer/,
  );
});

test("a re-export from a higher tier fails", () => {
  refused(
    run({
      files: {
        "syntax/a.ts": 'export { x } from "../delta/b.js";',
        "delta/b.ts": "export const x = 1;",
      },
      edit: (b) => (card(b, "delta").package = "peer"),
    }),
    /runtime package edge against the tier order: algebra -> peer \(syntax\/a\.ts -> delta\/b\.ts\)/,
  );
});

test("an owner edge outside the allow-list fails inside one package", () => {
  refused(
    run({
      files: {
        "syntax/a.ts": 'import { x } from "../schema/b.js"; export const y = x;',
        "schema/b.ts": "export const x = 1;",
      },
    }),
    /undeclared runtime owner edge: syntax -> schema/,
  );
});

test("a source file of a kind that the scan does not read fails", () => {
  for (const name of ["a.mts", "a.cts", "a.d.ts", "a.d.mts", "a.js", "a.mjs"])
    refused(
      run({ files: { [`delta/${name}`]: "export const x = 1;" } }),
      new RegExp(
        `delta/${name.replace(/\./g, "\\.")}: a source file of a kind that the graph check does not read`,
      ),
    );
});

test("a require call fails", () => {
  refused(
    run({
      files: {
        "delta/a.ts": 'export const m = require("../command/b.js");',
        "command/b.ts": "export const x = 1;",
      },
    }),
    /unsupported require import form/,
  );
});

test("a directory named aggregate is not the source root and fails", () => {
  refused(
    run({
      files: {
        "aggregate/leak.ts": 'export { x } from "../command/b.js";',
        "command/b.ts": "export const x = 1;",
      },
    }),
    /undeclared owner: aggregate \(aggregate\/leak\.ts\)/,
  );
});

const pin = hostModules["storage/sqlite-store.ts"].loader;
const [CONSTANT, LOCATION] = pin.statements;
const LOADER = [
  pin.import,
  'import { isAbsolute } from "node:path";',
  CONSTANT,
  LOCATION,
  `export const driver = ${pin.calls[0]};`,
].join("\n");
const loader = (source) => run({ files: { "storage/sqlite-store.ts": source } });

test("the pinned loader passes", () => {
  const result = loader(LOADER);
  assert.equal(result.status, 0, result.stderr);
});

test("the pinned loader passes beside a computed key that reads the constant", () => {
  const result = loader(
    LOADER + '\nexport const driverLabels = { [DRIVER]: "SQLite" };',
  );
  assert.equal(result.status, 0, result.stderr);
});

const loaderRefusals = [
  [
    "a dynamic import of node:module in the loader file",
    LOADER + '\nexport const m = import("node:module");',
    /node:module outside a pinned loader import/,
  ],
  [
    "a re-export of createRequire from node:module",
    LOADER + '\nexport { createRequire } from "node:module";',
    /createRequire call does not match its pin|node:module outside a pinned loader import/,
  ],
  [
    "a namespace import of node:module",
    LOADER.replace(
      'import { createRequire } from "node:module";',
      'import * as mod from "node:module";',
    ).replace("createRequire(location())", "mod.createRequire(location())"),
    /loader import does not match its pin/,
  ],
  [
    "a default import of node:module",
    LOADER.replace(
      'import { createRequire } from "node:module";',
      'import mod from "node:module";',
    ).replace("createRequire(location())", "mod.createRequire(location())"),
    /loader import does not match its pin/,
  ],
  [
    "an aliased import of createRequire",
    LOADER.replace("{ createRequire }", "{ createRequire as load }").replace(
      "createRequire(location())",
      "load(location())",
    ),
    /loader import does not match its pin/,
  ],
  [
    "a local alias of createRequire",
    LOADER + "\nconst load = createRequire;",
    /createRequire call does not match its pin/,
  ],
  [
    "a pinned call with another argument",
    LOADER.replace("(DRIVER);", '("../command/b.js");'),
    /createRequire call does not match its pin/,
  ],
  [
    "a second call of the pinned shape",
    LOADER + "\nexport const again = createRequire(location())(DRIVER);",
    /createRequire calls do not match their pin/,
  ],
  [
    "the constant's name declared again as an enum member",
    LOADER + '\nexport enum E { DRIVER = "../command/b.js" }',
    /loader name DRIVER is not declared exactly once/,
  ],
  [
    "the constant's name declared again as a parameter",
    LOADER + "\nexport function f(DRIVER: string) { return DRIVER; }",
    /loader name DRIVER is not declared exactly once/,
  ],
  [
    "the constant's name declared again by let",
    LOADER + '\nexport function g() { let DRIVER = "x"; return DRIVER; }',
    /loader name DRIVER is not declared exactly once/,
  ],
  [
    "a second declaration of createRequire",
    LOADER + "\nexport function h(createRequire: number) { return 1; }",
    /createRequire call does not match its pin/,
  ],
  [
    "a second declaration of the base function's name",
    LOADER + "\nexport function k(location: string) { return location; }",
    /loader name location is not declared exactly once/,
  ],
  [
    "a changed constant statement",
    LOADER.replace('"better-sqlite3";', '"../command/b.js";'),
    /loader name DRIVER is not declared exactly once, by a pinned statement/,
  ],
  [
    "the constant's name declared again as a quoted enum member",
    LOADER +
      '\nexport enum Probe { "DRIVER" = "../command/b.js", Count = 1 }',
    /loader name DRIVER is not declared exactly once/,
  ],
  [
    "the constant's name declared again as a computed property",
    LOADER + '\nexport const o = { ["DRIVER"]: 1 };',
    /loader name DRIVER is not declared exactly once/,
  ],
  [
    "the constant moved inside a function",
    LOADER.replace(CONSTANT, `export function g() {\n  ${CONSTANT}\n  return DRIVER;\n}`),
    /loader name DRIVER is not declared exactly once, by a pinned statement/,
  ],
  [
    "a base function with a changed body",
    LOADER.replace(
      "    return import.meta.url;",
      '    return new URL("../command/base.js", import.meta.url).href;',
    ),
    /loader name location is not declared exactly once, by a pinned statement/,
  ],
  [
    "a base function that is not declared",
    LOADER.replace(LOCATION, ""),
    /loader name location is not declared exactly once, by a pinned statement/,
  ],
  [
    "a file with no pinned call",
    LOADER.replace(`export const driver = ${pin.calls[0]};`, ""),
    /createRequire calls do not match their pin/,
  ],
  [
    "a dynamic import of the bare module spelling",
    LOADER + '\nexport const m = import("module");',
    /module outside a pinned loader import/,
  ],
  [
    "a template literal node:module",
    LOADER + "\nexport const m = import(`node:module`);",
    /node:module outside a pinned loader import/,
  ],
];
for (const [name, source, pattern] of loaderRefusals)
  test(`the loader pin refuses ${name}`, () => refused(loader(source), pattern));

test("a dynamic import of node:module in a file with no loader fails", () => {
  refused(
    run({ files: { "delta/a.ts": 'export const m = import("node:module");' } }),
    /node:module outside a pinned loader import/,
  );
});

test("createRequire in a file with no loader fails", () => {
  refused(
    run({ files: { "delta/a.ts": "export const createRequire = 1;" } }),
    /createRequire outside a declared loader/,
  );
});

test("the real source tree has its eight package entries", () => {
  const result = run({});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /8 package entries/);
});

test("a package entry that forwards a module of a higher tier fails", () => {
  refused(
    run({
      files: {
        "packages/store.ts": 'export { x } from "../reactor/a.js";',
        "reactor/a.ts": "export const x = 1;",
      },
    }),
    /packages\/store\.ts: the entry of store forwards reactor\/a\.ts, a module of peer/,
  );
});

test("the command entry may not forward reactor (MR-22), and the peer entry may", () => {
  const files = { "reactor/a.ts": "export const x = 1;" };
  refused(
    run({
      files: { ...files, "packages/command.ts": 'export { x } from "../reactor/a.js";' },
    }),
    /packages\/command\.ts: the entry of command forwards reactor\/a\.ts, a module of peer/,
  );
  const result = run({
    files: { ...files, "packages/peer.ts": 'export { x } from "../reactor/a.js";' },
  });
  assert.equal(result.status, 0, result.stderr);
});

test("a package entry that forwards a module of a lower tier fails", () => {
  refused(
    run({
      files: {
        "packages/peer.ts": 'export { x } from "../delta/a.js";',
        "delta/a.ts": "export const x = 1;",
      },
    }),
    /the entry of peer forwards delta\/a\.ts, a module of algebra/,
  );
});

test("a package entry with anything but export { ... } from fails", () => {
  for (const source of [
    'export * from "../delta/a.js";',
    'export * as a from "../delta/a.js";',
    "export const y = 1;",
    'import { x } from "../delta/a.js"; export { x };',
    'export type * from "../delta/a.js";',
    'export type { x } from "../delta/a.js";',
    'export { x as y } from "../delta/a.js";',
    'export { default } from "../delta/a.js";',
  ])
    refused(
      run({
        files: { "packages/algebra.ts": source, "delta/a.ts": "export const x = 1;" },
      }),
      /packages\/algebra\.ts: an entry module only re-exports names, with export \{ a, type B \} from, and renames none/,
    );
});

test("an aggregate entry point with anything but a named list fails", () => {
  for (const [file, source] of [
    ["node.ts", 'export * from "./packages/peer-node.js";'],
    ["store-sqlite.ts", 'export type * from "./packages/store-sqlite.js";'],
    ["index.ts", 'export { x as y } from "./packages/peer.js";'],
  ])
    refused(
      run({
        files: {
          [file]: source,
          "packages/peer.ts": 'export { x } from "../federation/a.js";',
          "packages/peer-node.ts": 'export { x } from "../federation/a.js";',
          "federation/a.ts": "export const x = 1;",
        },
      }),
      new RegExp(`${file.replace(".", "\\.")}: an entry module only re-exports names`),
    );
});

test("a file under packages that is not a declared entry fails", () => {
  refused(
    run({ files: { "packages/extra.ts": 'export { x } from "../delta/a.js";' } }),
    /undeclared package entry: packages\/extra\.ts/,
  );
});

test("a declared entry that matches no file fails under --source without --partial-source", () => {
  refused(
    run({
      files: { "delta/a.ts": "export const x = 1;" },
      edit: (b) => delete card(b, "storage").package_files,
      partial: false,
    }),
    /declared package entry matches no file: packages\/algebra\.ts/,
  );
});

test("a source module that imports a package entry fails", () => {
  refused(
    run({
      files: {
        "packages/algebra.ts": 'export { x } from "../delta/a.js";',
        "delta/a.ts": "export const x = 1;",
        "syntax/b.ts": 'import { x } from "../packages/algebra.js"; export const y = x;',
      },
    }),
    /syntax\/b\.ts imports the package entry packages\/algebra\.ts/,
  );
});

test("a source-root file that is not an aggregate entry point and forwards an entry fails", () => {
  refused(
    run({
      files: {
        "http.ts": 'export * from "./packages/peer-node-http.js";',
        "packages/peer-node-http.ts": 'export { x } from "../federation/a.js";',
        "federation/a.ts": "export const x = 1;",
      },
    }),
    /http\.ts imports the package entry packages\/peer-node-http\.ts/,
  );
});

test("a main tier entry that reaches a host module at runtime fails (PK-4)", () => {
  refused(
    run({
      files: {
        "packages/peer.ts": 'export { servePeer } from "../federation/http.js";',
        "federation/http.ts": "export const servePeer = 1;",
      },
    }),
    /packages\/peer\.ts reaches the host module federation\/http\.ts at runtime \(packages\/peer\.ts -> federation\/http\.ts\)/,
  );
});

test("a host entry may reach its host module, and a main entry may forward its types", () => {
  const result = run({
    files: {
      "packages/peer-node-http.ts": 'export { servePeer } from "../federation/http.js";',
      "packages/peer.ts": 'export { type Offer } from "../federation/http.js";',
      "federation/http.ts": "export const servePeer = 1; export type Offer = number;",
    },
  });
  assert.equal(result.status, 0, result.stderr);
});

test("the aggregate root that reaches a host module other than HTTP fails (PK-4)", () => {
  refused(
    run({
      files: {
        "index.ts": 'export { x } from "./packages/peer-node-http.js";',
        "packages/peer-node-http.ts": 'export { x } from "../federation/file-single-peer.js";',
        "federation/file-single-peer.ts": "export const x = 1;",
      },
    }),
    /index\.ts reaches the host module federation\/file-single-peer\.ts at runtime \(index\.ts -> packages\/peer-node-http\.ts -> federation\/file-single-peer\.ts\)/,
  );
});

test("an aggregate entry point that forwards a module other than its entries fails (PK-10)", () => {
  for (const [file, source, pattern] of [
    [
      "index.ts",
      'export { x } from "./packages/peer-node.js";',
      /index\.ts: the aggregate's \. forwards packages\/peer-node\.ts/,
    ],
    [
      "index.ts",
      'export { x } from "./delta/a.js";',
      /index\.ts: the aggregate's \. forwards delta\/a\.ts/,
    ],
    [
      "node.ts",
      'export { x } from "./packages/peer.js";',
      /node\.ts: the aggregate's \.\/node forwards packages\/peer\.ts/,
    ],
    [
      "store-sqlite.ts",
      'export { x } from "./storage/sqlite-store.js";',
      /store-sqlite\.ts: the aggregate's \.\/store\/sqlite forwards storage\/sqlite-store\.ts/,
    ],
  ])
    refused(
      run({
        files: {
          [file]: source,
          "packages/peer-node.ts": 'export { x } from "../federation/file-single-peer.js";',
          "packages/peer.ts": 'export { x } from "../federation/a.js";',
          "federation/file-single-peer.ts": "export const x = 1;",
          "federation/a.ts": "export const x = 1;",
          "delta/a.ts": "export const x = 1;",
          "storage/sqlite-store.ts": LOADER,
        },
      }),
      pattern,
    );
});

test("an aggregate entry point may forward one entry in several named lists, and no other statement", () => {
  const files = {
    "packages/store-sqlite.ts": 'export { x, type Y } from "../storage/sqlite-store.js";',
    "storage/sqlite-store.ts": LOADER,
  };
  const lists =
    'export { x } from "./packages/store-sqlite.js";\nexport { type Y } from "./packages/store-sqlite.js";';
  const result = run({ files: { ...files, "store-sqlite.ts": lists } });
  assert.equal(result.status, 0, result.stderr);
  refused(
    run({ files: { ...files, "store-sqlite.ts": `${lists}\nexport const z = 1;` } }),
    /store-sqlite\.ts: an entry module only re-exports names/,
  );
});

const repository = fileURLToPath(new URL("..", import.meta.url));
const realCards = boundaries().cards;

test("the map gives each key of the real tree one file, and each file one key (C-3)", () => {
  const ts = join(repository, scan.tsDirectory);
  const map = scan.sourceMap({ ts, cards: realCards });
  // Every file under every package root, by a walk of its own.
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  const physical = [...new Set(Object.values(scan.packageRoots({ ts })))].flatMap(walk).sort();
  assert.deepEqual([...map.files.map((f) => f.path)].sort(), physical);
  assert.equal(new Set(map.files.map((f) => f.path)).size, map.files.length);
  assert.equal(map.byPath.size, map.files.length);
  for (const f of map.files) {
    assert.equal(scan.sourcePath(f.key, { ts, cards: realCards }), f.path, f.key);
    assert.equal(f.package, scan.packageOfKey(f.key, realCards), f.key);
  }
  assert.equal(map.byKey.get("storage/sqlite-store.ts").package, "store-sqlite");
  assert.equal(map.byKey.get("packages/store-driver.ts").package, "store");
  assert.equal(map.byKey.get("index.ts").package, "aggregate");
});

// A tree in the layout of stage C2: one directory per package.
function laidOut(files) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-map-"));
  const directories = {
    ...Object.fromEntries(Object.keys(scan.packageDirectories).map((p) => [p, `packages/${p}`])),
    aggregate: ".",
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return { dir, directories };
}

test("in a layout with one directory per package, each file must sit in the root of the package that its card gives it (PK-1, C-3)", () => {
  const { dir, directories } = laidOut({
    "packages/algebra/src/delta/a.ts": "export const x = 1;",
    "packages/store/src/storage/b.ts": "export const y = 1;",
    "packages/store-sqlite/src/storage/sqlite-store.ts": "export const z = 1;",
  });
  try {
    const map = (extra = {}) => {
      for (const [path, text] of Object.entries(extra)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), text);
      }
      return scan.sourceMap({ ts: dir, cards: realCards, partial: true, directories });
    };
    assert.equal(map().byKey.get("storage/sqlite-store.ts").path, join(dir, "packages/store-sqlite/src/storage/sqlite-store.ts"));
    assert.throws(
      () => map({ "packages/algebra/src/storage/c.ts": "export const w = 1;" }),
      /storage\/c\.ts: a file in the source root of algebra, but the map gives its key storage\/c\.ts to store/,
    );
    rmSync(join(dir, "packages/algebra/src/storage"), { recursive: true });
    assert.throws(
      () => map({ "packages/store/src/storage/sqlite-statements.ts": "export const w = 1;" }),
      /storage\/sqlite-statements\.ts: a file in the source root of store, but the map gives its key storage\/sqlite-statements\.ts to store-sqlite/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A repository with the cards, a shared Rust read file and one other Rust test.
function rustReads({ shared, other = "fn main() {}\n" }) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-rust-reads-"));
  for (const [path, text] of Object.entries({
    "contracts/command/BOUNDARIES.json": JSON.stringify(boundaries()),
    [scan.rustSourceReads.file]: shared,
    "implementations/rust/tests/other.rs": other,
    "implementations/rust/examples/example.rs": "fn main() {}\n",
  })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
const SHARED = readFileSync(join(repository, scan.rustSourceReads.file), "utf8");

test("the Rust tests read storage/store.ts through one shared constant, at the file that the map names (C-3)", () => {
  scan.checkRustSourceReads(repository);
  for (const [shared, other, pattern] of [
    [SHARED.replace("/../ts/packages/store/src/storage/store.ts\"", "/../ts/src/storage/store.ts\""), undefined, /STORE_TS reads \/\.\.\/ts\/src\/storage\/store\.ts, but the map puts storage\/store\.ts at \.\.\/ts\/packages\/store\/src\/storage\/store\.ts/],
    [`${SHARED}pub const EXTRA: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../ts/src/x.ts");\n`, undefined, /must hold exactly the constants STORE_TS/],
    [`${SHARED}pub const EXTRA: &str = "../ts/src/x.ts";\n`, undefined, /must hold exactly the constants STORE_TS/],
    [SHARED, 'fn f() { let _ = concat!(env!("CARGO_MANIFEST_DIR"), "/../ts/src/storage/store.ts"); }\n', /implementations\/rust\/tests\/other\.rs reads TypeScript source by a path of its own/],
    [SHARED, 'fn f() { let _ = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../ts").join("src/storage/store.ts"); }\n', /implementations\/rust\/tests\/other\.rs reads TypeScript source by a path of its own/],
    [SHARED, 'const S: &str = include_str!("../../ts/src/storage/store.\\\n    ts");\n', /implementations\/rust\/tests\/other\.rs reads TypeScript source by a path of its own/],
    [SHARED, 'fn f() { let _a = "http://x"; let _b = "../ts/src/storage/store.ts"; }\n', /implementations\/rust\/tests\/other\.rs reads TypeScript source by a path of its own/],
    [SHARED, 'const PREFIX: &std::ffi::CStr = cr#"C:\\temp\\"#;\nconst S: &str = include_str!("../../ts/src/storage/store.ts");\n', /implementations\/rust\/tests\/other\.rs reads TypeScript source by a path of its own/],
    [SHARED, 'const S: &std::ffi::CStr = c"../ts/src/storage/store.ts";\n', /implementations\/rust\/tests\/other\.rs reads TypeScript source by a path of its own/],
  ]) {
    const dir = rustReads({ shared, other });
    try {
      assert.throws(() => scan.checkRustSourceReads(dir), pattern);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const dir = rustReads({
    shared: SHARED,
    other: '//! The memory tests of "store-digest.test.ts".\nconst M: &str = include_str!("../../ts/package.json");\n',
  });
  try {
    scan.checkRustSourceReads(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the TypeScript build identity of the towers is one ordered list from the map: sources, manifests, configurations and the lockfile (C-15)", () => {
  const inputs = scan.sourceInputs(repository);
  const labels = inputs.map(([label]) => label);
  assert.deepEqual(labels, [...labels].sort());
  const ts = join(repository, scan.tsDirectory);
  const paths = new Set(inputs.map(([, path]) => path));
  for (const f of scan.sourceMap({ ts, cards: realCards }).files) assert.ok(paths.has(f.path), f.key);
  for (const name of ["package.json", "package-lock.json", "tsconfig.json", "tsconfig.build.json"])
    assert.ok(paths.has(join(ts, name)), name);
  // The whole fingerprint input sequence of each tower and of the M4 replay, pinned by its exact
  // text: the mapped inputs in map order, then the adapter inputs of M4's recipe, then node.
  const common = "fingerprint(sourceInputs(root).map(([label,p])=>[label,hash(p)]).concat(";
  const adapter = "const adapter=join(root,'implementations/ts/tools/materialization-fixture.ts')";
  for (const [tool, pins] of [
    ["check-evidence-towers.mjs", [
      "const fixture=join(root,'implementations/ts/tools/evidence-fixture.ts')",
      `const sourceDigest=${common}[["adapter",hash(fixture)],["fixture-helper",hash(join(root,'implementations/ts/test/support/evidence-fixture.ts'))],["node",process.version]]));`,
    ]],
    ["check-materialization-towers.mjs", [adapter, `const builds={ts:'ts-source:'+${common}[['adapter',hash(adapter)],['node',process.version]])),`]],
    ["check-materialization-m3-towers.mjs", [adapter, `const builds={ts:'ts-source:'+${common}[['adapter',hash(adapter)],['node',process.version]])),`]],
    ["check-materialization-m4.mjs", [
      `const tsSource=extra=>'ts-source:'+${common}extra,[['node',process.version]]));`,
      "const commandBuilds={ts:tsSource([['adapter',hash(join(root,'implementations/ts/tools/materialization-fixture.ts'))]]),",
      "M1:{ts:tsSource([['adapter',hash(join(root,'implementations/ts/tools/evidence-fixture.ts'))],['fixture-helper',hash(join(root,'implementations/ts/test/support/evidence-fixture.ts'))]]),",
    ]],
  ]) {
    const text = readFileSync(join(repository, "tools", tool), "utf8");
    for (const pin of pins) assert.equal(text.split(pin).length, 2, `${tool}: ${pin}`);
    assert.equal(text.split("sourceInputs(").length, 2, tool);
    assert.doesNotMatch(text, /implementations\/ts\/src/, tool);
  }
});

test("the source fixture is built from the map: the copy has every key at the path that the map gives it (C-15)", async () => {
  const { copySourceTree } = await import("./source-fixture.mjs");
  const dir = mkdtempSync(join(tmpdir(), "rhz-source-fixture-"));
  try {
    const fixture = copySourceTree(dir);
    const real = scan.sourceMap({ ts: join(repository, scan.tsDirectory), cards: realCards });
    const copy = scan.sourceMap({ ts: fixture.ts, cards: scan.boundaryCards(dir) });
    assert.deepEqual([...copy.byKey.keys()], [...real.byKey.keys()]);
    for (const f of copy.files) assert.equal(fixture.path(f.key), f.path);
    for (const name of ["package.json", "tsconfig.json", "tsconfig.build.json"])
      assert.equal(readFileSync(join(fixture.ts, name), "utf8"), readFileSync(join(repository, scan.tsDirectory, name), "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an unterminated raw string or block comment in a Rust file is refused at once, with the file's name", () => {
  for (const [text, pattern] of [
    ['const S: &str = r#"abc";\n', /other\.rs: unterminated raw string literal/],
    ["/* open\nfn main() {}\n", /other\.rs: unterminated block comment/],
  ]) {
    const script = `import { rustStringLiterals } from ${JSON.stringify(new URL("./package-boundary-scan.mjs", import.meta.url).href)};
try { rustStringLiterals(${JSON.stringify(text)}, "other.rs"); console.log("accepted"); } catch (e) { console.log(e.message); }`;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
      timeout: 10_000,
    });
    assert.equal(result.status, 0, `the scan did not finish: ${result.signal ?? result.stderr}`);
    assert.match(result.stdout, pattern);
  }
});
