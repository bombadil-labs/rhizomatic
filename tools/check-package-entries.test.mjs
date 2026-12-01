import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { copySourceTree } from "./source-fixture.mjs";

const checker = fileURLToPath(
  new URL("./check-package-entries.mjs", import.meta.url),
);
const contract = (name) =>
  JSON.parse(
    readFileSync(new URL(`../contracts/${name}`, import.meta.url), "utf8"),
  );

// Runs the check on a copy of the packages that the map builds: their sources, manifests and build
// configs. `files` edits source files by key, `build` the aggregate's build options, `manifest`
// the aggregate's package.json, `tier` a tier package's package.json by name, `record` the
// record's entries, `frozen` the freeze.
function run({ files = {}, build, manifest, tier = {}, record, frozen } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-"));
  try {
    const fixture = copySourceTree(dir, { contracts: [] });
    const copy = fixture.ts;
    for (const [path, change] of Object.entries(files)) {
      const at = fixture.path(path);
      writeFileSync(at, change(readFileSync(at, "utf8")));
    }
    const b = JSON.parse(
      readFileSync(join(copy, "tsconfig.build.json"), "utf8"),
    );
    build?.(b.compilerOptions);
    writeFileSync(join(copy, "tsconfig.build.json"), JSON.stringify(b));
    const m = JSON.parse(readFileSync(join(copy, "package.json"), "utf8"));
    manifest?.(m);
    writeFileSync(join(copy, "package.json"), JSON.stringify(m));
    for (const [name, change] of Object.entries(tier)) {
      const at = join(copy, "packages", name, "package.json");
      const t = JSON.parse(readFileSync(at, "utf8"));
      change(t);
      writeFileSync(at, JSON.stringify(t));
    }
    const r = contract("package-entries.json");
    record?.(r.entries);
    writeFileSync(join(dir, "record.json"), JSON.stringify(r));
    const f = contract("aggregate-surface.json");
    frozen?.(f);
    writeFileSync(join(dir, "frozen.json"), JSON.stringify(f));
    return spawnSync(
      process.execPath,
      [
        checker,
        "--package",
        copy,
        "--record",
        join(dir, "record.json"),
        "--frozen",
        join(dir, "frozen.json"),
      ],
      { encoding: "utf8" },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function refused(result, pattern) {
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stderr, pattern);
}
const passed = (result) => assert.equal(result.status, 0, result.stderr);

const replace = (from, to) => (text) => {
  assert.ok(text.includes(from), `${from} is not in the file`);
  return text.replace(from, to);
};
const take = (list, name) => {
  assert.ok(list.includes(name), `${name} is not listed`);
  list.splice(list.indexOf(name), 1);
};
const STORE = "packages/store.ts";
const INTERNAL = "packages/store-internal.ts";
const PEER = "packages/peer.ts";
const route = (e, entry, name, module) => {
  e[entry].routes[name] = module;
};

test("the real package passes", () => {
  passed(spawnSync(process.execPath, [checker], { encoding: "utf8" }));
});

test("the copied package passes", () => passed(run()));

// §10.2, stage E1: each tarball carries its readme and both licence files. npm adds README.md
// and package.json on its own, but not LICENSE-MIT or LICENSE-APACHE.
// The npm cache is a new directory under the OS temp directory, so the test runs where the
// user's cache is read-only.
test("each of the six tarballs holds README.md, LICENSE-MIT, LICENSE-APACHE and package.json", () => {
  const cache = mkdtempSync(join(tmpdir(), "rhz-npm-cache-"));
  let pack;
  try {
    pack = spawnSync(
      "npm",
      ["pack", "--dry-run", "--json", "--ignore-scripts", "--workspaces", "--include-workspace-root", "--cache", cache],
      {
        cwd: fileURLToPath(new URL("../implementations/ts/", import.meta.url)),
        encoding: "utf8",
        shell: process.platform === "win32",
        timeout: 120_000,
      },
    );
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
  assert.equal(pack.status, 0, pack.stderr);
  const tarballs = JSON.parse(pack.stdout);
  assert.equal(tarballs.length, 6);
  for (const t of tarballs)
    for (const file of ["README.md", "LICENSE-MIT", "LICENSE-APACHE", "package.json"])
      assert.ok(t.files.some((f) => f.path === file), `${t.name} packs no ${file}`);
});

test("an export map other than the pinned one fails", () => {
  refused(
    run({ manifest: (m) => (m.exports["./node"].default = "./dist/index.js") }),
    /the package\.json export map is not the pinned map/,
  );
});

test("an aggregate export map without ./package.json fails against the pin", () => {
  refused(
    run({ manifest: (m) => delete m.exports["./package.json"] }),
    /the package\.json export map is not the pinned map/,
  );
});

test("an export target that the build config does not produce fails", () => {
  refused(
    run({
      manifest: (m) => (m.exports["./node"].default = "./dist/missing.js"),
      frozen: (f) => (f.exports["./node"].default = "./dist/missing.js"),
    }),
    /exports\["\.\/node"\] names a target that the build does not emit/,
  );
});

test("an export target whose names differ from the freeze fails", () => {
  const point = (map) =>
    (map["./node"] = {
      types: "./dist/index.d.ts",
      default: "./dist/index.js",
    });
  refused(
    run({ manifest: (m) => point(m.exports), frozen: (f) => point(f.exports) }),
    /the values of the aggregate's \.\/node differ from the freeze: lost FileDurablePeerStore; added /,
  );
});

test("a class that becomes a const keeps its value and loses its type, and the freeze fails", () => {
  refused(
    run({
      files: {
        "federation/file-single-peer.ts": replace(
          "export class FileDurablePeerStore implements DurablePeerStore {",
          "export const FileDurablePeerStore = class FileDurablePeerStore implements DurablePeerStore {",
        ),
      },
    }),
    /the types of the aggregate's \.\/node differ from the freeze: lost FileDurablePeerStore; added none/,
  );
});

test("an aggregate export that no entry carries fails in the build of the aggregate", () => {
  refused(
    run({
      files: {
        "packages/algebra.ts": replace("  canonicalBytes,\n", ""),
        "index.ts": replace("  canonicalBytes,\n", ""),
      },
    }),
    /the build of [a-z-]+:[\s\S]*canonicalBytes/,
  );
  refused(
    run({
      files: {
        "index.ts": (t) => `${t}export { canonicalBytes } from "@bombadil/rhizomatic-store";\n`,
      },
    }),
    /the build of aggregate:[\s\S]*has no exported member[^\n]*canonicalBytes/,
  );
});

test("an entry export that another package defines fails, through any forwarding module", () => {
  refused(
    run({
      files: {
        [PEER]: (t) => `${t}export { type ArrivalRecord } from "./federation/arrival.js";\n`,
      },
    }),
    /packages\/peer\.ts exports ArrivalRecord, which storage\/arrival-record\.ts of package store defines/,
  );
});

test("a type re-exported without the type keyword is still a type", () => {
  passed(
    run({
      files: {
        [STORE]: replace(
          "export { type ArrivalRecord } from",
          "export { ArrivalRecord } from",
        ),
      },
    }),
  );
});

test("a name carried by two entries fails", () => {
  refused(
    run({
      files: {
        [STORE]: (t) =>
          `${t}export { refuseMissing } from "./storage/open-store.js";\n`,
      },
    }),
    /refuseMissing is carried by two entries: packages\/store\.ts and packages\/store-driver\.ts|refuseMissing is carried by two entries: packages\/store-driver\.ts and packages\/store\.ts/,
  );
});

const USE = (specifier) => ({
  "federation/single-peer.ts": (t) =>
    replace(
      "      arrivals: state.base.arrivals.map((row) => ({ ...row })),",
      "      arrivals: state.base.arrivals.map((row) => copyArrival(row)),",
    )(`import { copyArrival } from "${specifier}";\n${t}`),
});
const CARRY = (e) => {
  e[INTERNAL].internal.storage.values = [...e[INTERNAL].internal.storage.values, "copyArrival"].sort();
  route(e, INTERNAL, "copyArrival", "storage/copy.ts");
};

test("a new cross-package use that no entry exports fails in the build", () => {
  refused(
    run({ files: USE("@bombadil/rhizomatic-store/internal") }),
    /the build of peer:[\s\S]*has no exported member[^\n]*copyArrival/,
  );
});

test("a new cross-package use passes once the internal entry and the record carry it", () => {
  passed(
    run({
      files: {
        ...USE("@bombadil/rhizomatic-store/internal"),
        [INTERNAL]: replace("export { ownFields } from", "export { copyArrival, ownFields } from"),
      },
      record: CARRY,
    }),
  );
});

test("a name that only another package imports belongs in the internal entry, not the root (C-7)", () => {
  refused(
    run({
      files: {
        ...USE("@bombadil/rhizomatic-store"),
        [STORE]: (t) => `${t}export { copyArrival } from "./storage/copy.js";\n`,
      },
    }),
    /copyArrival, which peer imports, belongs in packages\/store-internal\.ts, not packages\/store\.ts/,
  );
});

test("a public name in an internal entry fails (C-7)", () => {
  refused(
    run({
      files: {
        [STORE]: replace("  openStore,\n", ""),
        [INTERNAL]: (t) => `${t}export { openStore } from "./storage/open-store.js";\n`,
        "index.ts": (t) =>
          `${replace("  openStore,\n", "")(t)}export { openStore } from "@bombadil/rhizomatic-store/internal";\n`,
      },
    }),
    /packages\/store-internal\.ts exports openStore, which the aggregate publishes; a public name is never internal/,
  );
});

test("an entry export that is neither published nor imported by another package fails", () => {
  refused(
    run({
      files: {
        [INTERNAL]: replace("export { ownFields } from", "export { copyArrival, ownFields } from"),
      },
    }),
    /packages\/store-internal\.ts exports copyArrival, which the aggregate does not publish and no other package imports/,
  );
});

test("a record that does not list an entry export fails", () => {
  refused(
    run({
      record: (e) => take(e[INTERNAL].internal.storage.values, "createReadCache"),
    }),
    /the record's internal part of packages\/store-internal\.ts is wrong/,
  );
});

test("a record that lists a name in another meaning or owner fails", () => {
  refused(
    run({
      record: (e) => {
        take(e[INTERNAL].internal.storage.values, "createReadCache");
        e[INTERNAL].internal.storage.types = [
          ...e[INTERNAL].internal.storage.types,
          "createReadCache",
        ].sort();
      },
    }),
    /the record's internal part of packages\/store-internal\.ts is wrong/,
  );
  refused(
    run({
      record: (e) => {
        take(e[INTERNAL].internal.storage.values, "createReadCache");
        e[INTERNAL].internal.delta = { values: ["createReadCache"], types: [] };
      },
    }),
    /the record's internal part of packages\/store-internal\.ts is wrong/,
  );
});

test("a record that lists a public name as internal fails", () => {
  refused(
    run({
      record: (e) => {
        take(e[STORE].public.storage.values, "openStore");
        e[STORE].internal.storage = { values: ["openStore"], types: [] };
      },
    }),
    /the record's public part of packages\/store\.ts is wrong/,
  );
});

test("a record with a wrong route fails, and so does one that drops the facade module (C-13)", () => {
  refused(
    run({ record: (e) => route(e, STORE, "openStore", "storage/memory-store.ts") }),
    /the record's routes of packages\/store\.ts are wrong/,
  );
  refused(
    run({
      record: (e) =>
        route(e, PEER, "planMaterializationControl", "reactor/materialization-control.ts"),
    }),
    /the record's routes of packages\/peer\.ts are wrong/,
  );
});

test("a record whose entries are not the declared entries fails", () => {
  refused(
    run({ record: (e) => delete e["packages/store-driver.ts"] }),
    /the record's entries are not the declared package entries/,
  );
});

test("a build that emits nothing fails", () => {
  refused(run({ build: (o) => (o.noEmit = true) }), /the build of aggregate emits no files/);
});

test("a compiler diagnostic in any of the six builds fails", () => {
  refused(
    run({ files: { "storage/copy.ts": (t) => `${t}\nexport const broken: number = "text";\n` } }),
    /the build of store:[\s\S]*Type 'string' is not assignable to type 'number'/,
  );
});

test("the later builds read the declarations that the earlier builds emit in memory, not a dist on disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-stale-"));
  try {
    const fixture = copySourceTree(dir, { contracts: [] });
    for (const name of ["algebra", "store", "peer"]) {
      mkdirSync(join(fixture.ts, "packages", name, "dist"), { recursive: true });
      for (const file of ["index", "internal"]) {
        writeFileSync(join(fixture.ts, "packages", name, "dist", `${file}.d.ts`), "export declare const stale: 1;\n");
        writeFileSync(join(fixture.ts, "packages", name, "dist", `${file}.js`), "export const stale = 1;\n");
      }
    }
    passed(spawnSync(process.execPath, [checker, "--package", fixture.ts], { encoding: "utf8" }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a tier package's main, types and typesVersions must serve a consumer without the export map", () => {
  for (const [name, change, pattern] of [
    ["algebra", (m) => (m.main = "./dist/internal.js"), /@bombadil\/rhizomatic-algebra gives main \.\/dist\/internal\.js/],
    ["store", (m) => delete m.types, /@bombadil\/rhizomatic-store gives main \.\/dist\/index\.js and types undefined/],
    ["peer", (m) => delete m.typesVersions["*"]["node/http"], /names @bombadil\/rhizomatic-peer\/node\/http, which the typesVersions of @bombadil\/rhizomatic-peer does not map/],
    ["store", (m) => (m.typesVersions["*"].driver = ["./dist/driver.d.ts"]), /typesVersions of @bombadil\/rhizomatic-store maps driver, which no emitted declaration names/],
    ["peer", (m) => (m.typesVersions["*"].node = ["./dist/index.d.ts"]), /typesVersions of @bombadil\/rhizomatic-peer maps node to \["\.\/dist\/index\.d\.ts"\]/],
  ])
    refused(run({ tier: { [name]: change } }), pattern);
});

test("a JSDoc example that names a package subpath is no declaration dependency", () => {
  passed(
    run({
      files: {
        "federation/single-peer.ts": (t) =>
          `/**\n * Example: import { admit } from "@bombadil/rhizomatic-store/driver";\n */\nexport const exampleNote = 1;\n${t}`,
      },
    }),
  );
});

test("a tier export map other than @bombadil/source, types and default, in that order, fails (C-4)", () => {
  const SOURCE = "@bombadil/source";
  for (const change of [
    (m) => (m.exports["./internal"] = { types: m.exports["./internal"].types, [SOURCE]: m.exports["./internal"][SOURCE], default: m.exports["./internal"].default }),
    (m) => delete m.exports["./internal"][SOURCE],
    (m) => (m.exports["./internal"][SOURCE] = "./src/index.ts"),
    (m) => (m.exports["./internal"] = { source: m.exports["./internal"][SOURCE], types: m.exports["./internal"].types, default: m.exports["./internal"].default }),
    (m) => delete m.exports["./internal"],
    (m) => (m.exports["./extra"] = m.exports["."]),
    (m) => delete m.exports["./package.json"],
  ])
    refused(
      run({ tier: { store: change } }),
      /the export map of @bombadil\/rhizomatic-store is not .*: each entry has @bombadil\/source, types and default, in that order, and \.\/package\.json is exported/,
    );
});

test("a tier package whose declarations name a Node builtin and that does not depend on @types/node fails (§10.2)", () => {
  refused(
    run({ tier: { peer: (m) => delete m.dependencies["@types/node"] } }),
    /the declarations of @bombadil\/rhizomatic-peer name a Node builtin \(packages\/peer\/dist\/federation\/http\.d\.ts\), and its dependencies do not declare @types\/node/,
  );
});

test("an emitted declaration that names node:http without the preserved node reference fails (§10.2)", () => {
  refused(
    run({
      files: {
        "federation/http.ts": replace('/// <reference types="node" preserve="true" />\n', ""),
      },
    }),
    /packages\/peer\/dist\/federation\/http\.d\.ts names node:http without \/\/\/ <reference types="node" preserve="true" \/>/,
  );
});

test("a side-effect import of a Node builtin counts: without the reference, and without the dependency, it fails (§10.2)", () => {
  refused(
    run({ files: { "storage/sqlite-store.ts": (t) => `import "node:fs";\n${t}` } }),
    /packages\/store-sqlite\/dist\/storage\/sqlite-store\.d\.ts names node:fs without \/\/\/ <reference types="node" preserve="true" \/>/,
  );
  refused(
    run({
      files: {
        "storage/sqlite-store.ts": (t) =>
          `/// <reference types="node" preserve="true" />\nimport "node:fs";\n${t}`,
      },
    }),
    /the declarations of @bombadil\/rhizomatic-store-sqlite name a Node builtin \(packages\/store-sqlite\/dist\/storage\/sqlite-store\.d\.ts\), and its dependencies do not declare @types\/node/,
  );
});

test("a build that strips @internal declarations fails", () => {
  refused(
    run({
      build: (o) => (o.stripInternal = true),
      files: {
        "federation/http.ts": replace(
          "export function servePeer(",
          "/** @internal */\nexport function servePeer(",
        ),
      },
    }),
    /the build sets stripInternal; the check reads the forwarding declarations and cannot see a stripped definition/,
  );
});

test("an export type * target is read from what the build emits, and refused", () => {
  refused(
    run({
      files: {
        "node.ts": () => 'export type * from "@bombadil/rhizomatic-peer/node";\n',
      },
    }),
    /dist\/node\.d\.ts: the build emits a form that the check does not read/,
  );
});

const KIND = (kind) => ({
  "storage/arrival-record.ts": (t) =>
    `${t}\nexport ${kind} ArrivalKind {\n  Local = 1,\n}\n`,
  [INTERNAL]: (t) => `${t}export { ArrivalKind } from "./storage/arrival-record.js";\n`,
});
const KIND_RECORD = (e) => {
  e[INTERNAL].internal.storage.values = [
    ...e[INTERNAL].internal.storage.values,
    "ArrivalKind",
  ].sort();
  e[INTERNAL].internal.storage.types = [
    ...e[INTERNAL].internal.storage.types,
    "ArrivalKind",
  ].sort();
  route(e, INTERNAL, "ArrivalKind", "storage/arrival-record.ts");
};

test("a const enum that a peer module reads as a value fails: the build emits no value", () => {
  refused(
    run({
      files: {
        ...KIND("const enum"),
        "federation/single-peer.ts": (t) =>
          `import { ArrivalKind } from "@bombadil/rhizomatic-store/internal";\nexport const localKind = ArrivalKind.Local;\n${t}`,
      },
      record: KIND_RECORD,
    }),
    /packages\/store-internal\.ts does not carry the value meaning of ArrivalKind, which peer uses/,
  );
});

test("a qualified import type names its top-level binding, and an outside import type is outside the rule", () => {
  passed(
    run({
      files: {
        ...KIND("enum"),
        "federation/single-peer.ts": (t) =>
          `${t}\nexport type LocalKind = import("@bombadil/rhizomatic-store/internal").ArrivalKind.Local;\n`,
        "delta/hash.ts": (t) =>
          `${t}\nexport type Hex = typeof import("@noble/hashes/utils").bytesToHex;\n`,
      },
      record: KIND_RECORD,
    }),
  );
});

test("an internal name that its entry carries as a type only fails when a peer module constructs it", () => {
  refused(
    run({
      files: { [INTERNAL]: replace("missing, Run }", "missing, type Run }") },
      record: (e) => take(e[INTERNAL].internal.storage.values, "Run"),
    }),
    /the build of peer:[\s\S]*'Run' cannot be used as a value because it was exported using 'export type'/,
  );
});

for (const [form, line] of [
  [
    "a namespace import",
    'import * as storing from "@bombadil/rhizomatic-store";\nvoid storing;',
  ],
  ["a side-effect import", 'import "@bombadil/rhizomatic-store";'],
  [
    "a dynamic import",
    'export const load = () => import("@bombadil/rhizomatic-store");',
  ],
  [
    "an indexed import type",
    'export type Open = (typeof import("@bombadil/rhizomatic-store"))["openStore"];',
  ],
  ["export *", 'export * from "@bombadil/rhizomatic-store/driver";'],
  ["its own package by name", 'import { OrdinaryJournalPeer } from "@bombadil/rhizomatic-peer";\nvoid OrdinaryJournalPeer;'],
])
  test(`${form} from another package fails`, () => {
    refused(
      run({ files: { "federation/single-peer.ts": (t) => `${line}\n${t}` } }),
      /federation\/single-peer\.ts: unsupported cross-package import form/,
    );
  });

test("a default import from another package fails in the build", () => {
  refused(
    run({
      files: {
        "federation/single-peer.ts": (t) =>
          `import storing from "@bombadil/rhizomatic-store";\nvoid storing;\n${t}`,
      },
    }),
    /the build of peer:[\s\S]*has no default export/,
  );
});

test("a cross-package import of a renamed re-export fails", () => {
  refused(
    run({
      files: {
        "storage/copy.ts": (t) =>
          `${t}\nexport { copyArrival as cloneArrival };\n`,
        [INTERNAL]: (t) => `${t}export { cloneArrival } from "./storage/copy.js";\n`,
        "federation/single-peer.ts": (t) =>
          `import { cloneArrival } from "@bombadil/rhizomatic-store/internal";\nvoid cloneArrival;\n${t}`,
      },
    }),
    /federation\/single-peer\.ts: unsupported cross-package import form \(cloneArrival renames copyArrival\)/,
  );
});

test("the export map and the record groups pass in another key order", () => {
  passed(
    run({
      manifest: (m) =>
        (m.exports = Object.fromEntries(Object.entries(m.exports).reverse())),
      record: (e) => {
        for (const part of [
          e[STORE].public,
          e[INTERNAL].internal,
          e["packages/algebra.ts"].public,
        ])
          for (const [owner, g] of Object.entries(part).reverse()) {
            delete part[owner];
            part[owner] = { types: g.types, values: g.values };
          }
      },
    }),
  );
});

test("an aggregate target that declares one more name fails the freeze", () => {
  refused(
    run({
      files: {
        "index.ts": (t) =>
          `${t}export { type createReadCache } from "@bombadil/rhizomatic-store/internal";\n`,
      },
    }),
    /the declarations of the aggregate's \. differ from the freeze: lost none; added createReadCache/,
  );
});
