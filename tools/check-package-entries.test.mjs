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
// source files, `manifest` the package.json, `record` the record's entries, `frozen` the freeze.
function run({ files = {}, manifest, record, frozen } = {}) {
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
    /exports\["\.\/node"\]\.default is \.\/dist\/missing\.js, which the build does not produce/,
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
      record: (e) => take(e["packages/algebra.ts"].public.delta.values, "canonicalBytes"),
    }),
    /the aggregate's \. exports canonicalBytes, which no entry carries/,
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
    /the record's needed part of packages\/store\.ts is wrong: it lacks createReadCache \(values of storage\)/,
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
    /lacks createReadCache \(values of storage\); it should not list createReadCache \(types of storage\)/,
  );
  refused(
    run({
      record: (e) => {
        take(e[STORE].needed.storage.values, "createReadCache");
        e[STORE].needed.delta = { values: ["createReadCache"], types: [] };
      },
    }),
    /it should not list createReadCache \(values of delta\)/,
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
    /the record's public part of packages\/store\.ts is wrong: it lacks openStore/,
  );
});

test("a record whose entries are not the declared entries fails", () => {
  refused(
    run({ record: (e) => delete e["packages/store-driver.ts"] }),
    /the record's entries are not the declared package entries/,
  );
});
