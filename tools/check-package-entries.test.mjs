import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const checker = fileURLToPath(
  new URL("./check-package-entries.mjs", import.meta.url),
);
const source = fileURLToPath(
  new URL("../implementations/ts/src", import.meta.url),
);
const recordFile = fileURLToPath(
  new URL("../contracts/package-entries.json", import.meta.url),
);
const ENTRY = ["packages/algebra.ts", "packages/store.ts", "packages/peer.ts"];

// Runs the check on a copy of the entry modules, the aggregate's entry points and the record.
function run({ files = {}, edit } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-"));
  try {
    for (const path of ["packages", "index.ts", "node.ts", "store-sqlite.ts"])
      cpSync(join(source, path), join(dir, "src", path), { recursive: true });
    for (const [path, change] of Object.entries(files)) {
      const at = join(dir, "src", path);
      writeFileSync(at, change(readFileSync(at, "utf8")));
    }
    const record = JSON.parse(readFileSync(recordFile, "utf8"));
    edit?.(record.entries);
    writeFileSync(join(dir, "record.json"), JSON.stringify(record));
    return spawnSync(
      process.execPath,
      [
        checker,
        "--source",
        join(dir, "src"),
        "--record",
        join(dir, "record.json"),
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

const drop = (name) => (text) => {
  const next = text.replace(new RegExp(`\\b${name},\\s*`), "");
  assert.notEqual(next, text, `${name} is not in the entry`);
  return next;
};
const without = (list, name) => list.splice(list.indexOf(name), 1);

test("the real entries and record pass", () => {
  const result = spawnSync(process.execPath, [checker], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /8 entries, 510 names, 450 aggregate exports/);
});

test("the copied entries and record pass", () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
});

test("an aggregate export that no entry carries fails", () => {
  refused(
    run({
      files: { [ENTRY[0]]: drop("canonicalBytes") },
      edit: (e) => without(e[ENTRY[0]].public.delta.values, "canonicalBytes"),
    }),
    /the aggregate's \. exports canonicalBytes, which no entry carries/,
  );
});

test("an entry export that the record does not list fails", () => {
  refused(
    run({
      edit: (e) =>
        without(e[ENTRY[1]].needed.storage.values, "createReadCache"),
    }),
    /packages\/store\.ts exports createReadCache, which the record does not list/,
  );
});

test("a record name that the entry does not export fails", () => {
  refused(
    run({ files: { [ENTRY[1]]: drop("createReadCache") } }),
    /the record lists createReadCache for packages\/store\.ts, which does not export it/,
  );
});

test("a record that lists a name in another kind or owner fails", () => {
  refused(
    run({
      edit: (e) => {
        without(e[ENTRY[1]].needed.storage.values, "createReadCache");
        e[ENTRY[1]].needed.storage.types.push("createReadCache");
      },
    }),
    /exports createReadCache as values of storage; the record lists it as types of storage/,
  );
  refused(
    run({
      edit: (e) => {
        without(e[ENTRY[1]].needed.storage.values, "createReadCache");
        e[ENTRY[1]].needed.delta = { values: ["createReadCache"], types: [] };
      },
    }),
    /exports createReadCache as values of storage; the record lists it as values of delta/,
  );
});

test("a name carried by two entries fails", () => {
  refused(
    run({
      files: {
        [ENTRY[2]]: (text) =>
          `${text}export { compareUtf8 } from "../delta/cbor.js";\n`,
      },
      edit: (e) => (e[ENTRY[2]].needed.delta = { values: ["compareUtf8"] }),
    }),
    /compareUtf8 is carried by two entries: packages\/algebra\.ts and packages\/peer\.ts/,
  );
});

test("a public name that the aggregate does not export fails", () => {
  refused(
    run({
      edit: (e) => {
        without(e[ENTRY[1]].needed.storage.values, "createReadCache");
        e[ENTRY[1]].public.storage.values.push("createReadCache");
      },
    }),
    /packages\/store\.ts: public name createReadCache is not exported by the aggregate/,
  );
});

test("a needed name that the aggregate exports fails", () => {
  refused(
    run({
      edit: (e) => {
        without(e[ENTRY[1]].public.storage.values, "openStore");
        e[ENTRY[1]].needed.storage.values.push("openStore");
      },
    }),
    /packages\/store\.ts: needed name openStore is exported by the aggregate/,
  );
});

test("a record whose entries are not the declared entries fails", () => {
  refused(
    run({ edit: (e) => delete e["packages/store-driver.ts"] }),
    /the record's entries are not the declared package entries/,
  );
});

test("an entry that renames a name fails", () => {
  refused(
    run({
      files: {
        [ENTRY[1]]: (text) =>
          text.replace("createReadCache,", "createReadCache as c,"),
      },
    }),
    /packages\/store\.ts: createReadCache is renamed/,
  );
});
