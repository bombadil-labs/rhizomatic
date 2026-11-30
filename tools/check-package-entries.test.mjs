import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(
  new URL("./check-package-entries.mjs", import.meta.url),
);
const pkg = fileURLToPath(new URL("../implementations/ts", import.meta.url));
const contract = (name) =>
  JSON.parse(
    readFileSync(new URL(`../contracts/${name}`, import.meta.url), "utf8"),
  );

// Runs the check on a copy of the package: its sources, manifest and build config. `files` edits
// source files, `build` the build options, `manifest` the package.json, `record` the record's
// entries, `frozen` the freeze.
function run({ files = {}, build, manifest, record, frozen } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-"));
  try {
    const copy = join(dir, "ts");
    mkdirSync(copy);
    cpSync(join(pkg, "src"), join(copy, "src"), { recursive: true });
    for (const f of ["package.json", "tsconfig.json", "tsconfig.build.json"])
      cpSync(join(pkg, f), join(copy, f));
    symlinkSync(
      join(pkg, "node_modules"),
      join(copy, "node_modules"),
      "junction",
    );
    for (const [path, change] of Object.entries(files)) {
      const at = join(copy, "src", path);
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
const PEER = "packages/peer.ts";

test("the real package passes", () => {
  passed(spawnSync(process.execPath, [checker], { encoding: "utf8" }));
});

test("the copied package passes", () => passed(run()));

test("an export map other than the pinned one fails", () => {
  refused(
    run({ manifest: (m) => (m.exports["./node"].default = "./dist/index.js") }),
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

test("an aggregate export that no entry carries fails", () => {
  refused(
    run({
      files: {
        "packages/algebra.ts": replace("  canonicalBytes,\n", ""),
        "index.ts": (t) =>
          `${replace("  canonicalBytes,\n", "")(t)}export { canonicalBytes } from "./delta/delta.js";\n`,
      },
      record: (e) =>
        take(e["packages/algebra.ts"].public.delta.values, "canonicalBytes"),
    }),
    /the aggregate's index\.ts exports canonicalBytes, which no entry carries/,
  );
});

test("an entry export that another package defines fails, through any forwarding module", () => {
  refused(
    run({
      files: {
        [STORE]: replace(
          'export { type ArrivalRecord } from "../storage/arrival-record.js";\n',
          "",
        ),
        [PEER]: (t) =>
          `${t}export { type ArrivalRecord } from "../federation/arrival.js";\n`,
        "index.ts": (t) =>
          `${replace("  type ArrivalRecord,\n", "")(t)}export { type ArrivalRecord } from "./packages/peer.js";\n`,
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
          `${t}export { refuseMissing } from "../storage/open-store.js";\n`,
      },
    }),
    /refuseMissing is carried by two entries: packages\/store\.ts and packages\/store-driver\.ts|refuseMissing is carried by two entries: packages\/store-driver\.ts and packages\/store\.ts/,
  );
});

const USE = {
  "federation/single-peer.ts": (t) =>
    replace(
      "      arrivals: state.base.arrivals.map((row) => ({ ...row })),",
      "      arrivals: state.base.arrivals.map((row) => copyArrival(row)),",
    )(`import { copyArrival } from "../storage/copy.js";\n${t}`),
};

test("a new cross-package use that no entry exports fails", () => {
  refused(
    run({ files: USE }),
    /packages\/store\.ts does not export copyArrival, which peer imports from storage\/copy\.ts/,
  );
});

test("a new cross-package use passes once the entry and the record carry it", () => {
  passed(
    run({
      files: {
        ...USE,
        [STORE]: replace(
          "export { ownFields } from",
          "export { copyArrival, ownFields } from",
        ),
      },
      record: (e) => {
        e[STORE].needed.storage.values = [
          ...e[STORE].needed.storage.values,
          "copyArrival",
        ].sort();
      },
    }),
  );
});

test("an entry export that is neither published nor needed fails", () => {
  refused(
    run({
      files: {
        [STORE]: replace(
          "export { ownFields } from",
          "export { copyArrival, ownFields } from",
        ),
      },
    }),
    /packages\/store\.ts exports copyArrival, which the aggregate does not publish and no other package imports/,
  );
});

test("a record that does not list an entry export fails", () => {
  refused(
    run({
      record: (e) => take(e[STORE].needed.storage.values, "createReadCache"),
    }),
    /the record's needed part of packages\/store\.ts is wrong/,
  );
});

test("a record that lists a name in another meaning or owner fails", () => {
  refused(
    run({
      record: (e) => {
        take(e[STORE].needed.storage.values, "createReadCache");
        e[STORE].needed.storage.types = [
          ...e[STORE].needed.storage.types,
          "createReadCache",
        ].sort();
      },
    }),
    /the record's needed part of packages\/store\.ts is wrong/,
  );
  refused(
    run({
      record: (e) => {
        take(e[STORE].needed.storage.values, "createReadCache");
        e[STORE].needed.delta = { values: ["createReadCache"], types: [] };
      },
    }),
    /the record's needed part of packages\/store\.ts is wrong/,
  );
});

test("a record that lists a public name as needed fails", () => {
  refused(
    run({
      record: (e) => {
        take(e[STORE].public.storage.values, "openStore");
        e[STORE].needed.storage.values = [
          ...e[STORE].needed.storage.values,
          "openStore",
        ].sort();
      },
    }),
    /the record's public part of packages\/store\.ts is wrong/,
  );
});

test("a record whose entries are not the declared entries fails", () => {
  refused(
    run({ record: (e) => delete e["packages/store-driver.ts"] }),
    /the record's entries are not the declared package entries/,
  );
});

test("a build that emits nothing fails", () => {
  refused(run({ build: (o) => (o.noEmit = true) }), /the build emits no files/);
});

test("a target whose declarations lose a name fails the freeze", () => {
  refused(
    run({
      build: (o) => (o.stripInternal = true),
      files: { "node.ts": (t) => `/** @internal */\n${t}` },
    }),
    /the types of the aggregate's \.\/node differ from the freeze: lost FileDurablePeerStore; added none/,
  );
});

test("an export type * target is read from what the build emits, and refused", () => {
  refused(
    run({
      files: {
        "node.ts": () => 'export type * from "./packages/peer-node.js";\n',
      },
    }),
    /dist\/node\.d\.ts: the build emits a form that the check does not read/,
  );
});

const KIND = (kind) => ({
  "storage/arrival-record.ts": (t) =>
    `${t}\nexport ${kind} ArrivalKind {\n  Local = 1,\n}\n`,
  [STORE]: replace(
    "export { type ArrivalRecord } from",
    "export { ArrivalKind, type ArrivalRecord } from",
  ),
});
const KIND_RECORD = (e) => {
  e[STORE].needed.storage.values = [
    ...e[STORE].needed.storage.values,
    "ArrivalKind",
  ].sort();
  e[STORE].needed.storage.types = [
    ...e[STORE].needed.storage.types,
    "ArrivalKind",
  ].sort();
};

test("a const enum that a peer module reads as a value fails: the build emits no value", () => {
  refused(
    run({
      files: {
        ...KIND("const enum"),
        "federation/single-peer.ts": (t) =>
          `import { ArrivalKind } from "../storage/arrival-record.js";\nexport const localKind = ArrivalKind.Local;\n${t}`,
      },
      record: KIND_RECORD,
    }),
    /packages\/store\.ts does not carry the value meaning of ArrivalKind, which peer uses/,
  );
});

test("a qualified import type names its top-level binding, and an outside import type is outside the rule", () => {
  passed(
    run({
      files: {
        ...KIND("enum"),
        "federation/single-peer.ts": (t) =>
          `${t}\nexport type LocalKind = import("../storage/arrival-record.js").ArrivalKind.Local;\n`,
        "delta/hash.ts": (t) =>
          `${t}\nexport type Hex = typeof import("@noble/hashes/utils").bytesToHex;\n`,
      },
      record: KIND_RECORD,
    }),
  );
});

test("a needed name that its entry carries as a type only fails when a peer module constructs it", () => {
  refused(
    run({
      files: { [STORE]: replace("  Run,\n", "  type Run,\n") },
      record: (e) => take(e[STORE].needed.storage.values, "Run"),
    }),
    /packages\/store\.ts does not carry the value meaning of Run, which peer uses/,
  );
});

for (const [form, line] of [
  [
    "a namespace import",
    'import * as copying from "../storage/copy.js";\nvoid copying;',
  ],
  [
    "a default import",
    'import copying, { copyArrival } from "../storage/copy.js";\nvoid copying, copyArrival;',
  ],
  ["a side-effect import", 'import "../storage/copy.js";'],
  [
    "a dynamic import",
    'export const load = () => import("../storage/copy.js");',
  ],
  [
    "an indexed import type",
    'export type Copy = (typeof import("../storage/copy.js"))["copyArrival"];',
  ],
  ["export *", 'export * from "../storage/copy.js";'],
])
  test(`${form} from another package fails`, () => {
    refused(
      run({ files: { "federation/single-peer.ts": (t) => `${line}\n${t}` } }),
      /federation\/single-peer\.ts: unsupported cross-package import form/,
    );
  });

test("a cross-package import of a renamed re-export fails", () => {
  refused(
    run({
      files: {
        "storage/copy.ts": (t) =>
          `${t}\nexport { copyArrival as cloneArrival };\n`,
        "federation/single-peer.ts": (t) =>
          `import { cloneArrival } from "../storage/copy.js";\nvoid cloneArrival;\n${t}`,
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
          ...Object.values(e[STORE]),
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

test("an aggregate target whose declarations lose a value name fails the freeze", () => {
  refused(
    run({
      build: (o) => (o.stripInternal = true),
      files: {
        "index.ts": replace(
          "export { offerFor,",
          "/** @internal */\nexport { offerFor,",
        ),
      },
    }),
    /the declarations of the aggregate's \. differ from the freeze: lost offerFor, pullFromUrl, servePeer; added none/,
  );
});

test("an aggregate target that declares one more name fails the freeze", () => {
  refused(
    run({
      files: {
        "index.ts": (t) =>
          `${t}export { type createReadCache } from "./packages/store.js";\n`,
      },
      record: (e) => {
        take(e[STORE].needed.storage.values, "createReadCache");
        e[STORE].public.storage.values.push("createReadCache");
      },
    }),
    /the declarations of the aggregate's \. differ from the freeze: lost none; added createReadCache/,
  );
});
