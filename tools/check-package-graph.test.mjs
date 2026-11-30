import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

function run({ files, edit, partial = true }) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-graph-"));
  try {
    const args = [checker];
    if (files) {
      for (const [path, source] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, "src", path)), { recursive: true });
        writeFileSync(join(dir, "src", path), source);
      }
      args.push("--source", join(dir, "src"));
      if (partial) args.push("--partial-source");
    }
    if (edit) {
      const b = boundaries();
      edit(b);
      writeFileSync(join(dir, "BOUNDARIES.json"), JSON.stringify(b));
      args.push("--boundaries", join(dir, "BOUNDARIES.json"));
    }
    return spawnSync(process.execPath, args, { encoding: "utf8" });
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

test("a createRequire load of a local file is an edge that the owner rules check", () => {
  refused(
    run({
      files: {
        "storage/sqlite-store.ts":
          'import { createRequire } from "node:module"; export const m = createRequire(import.meta.url)("../command/b.js");',
        "command/b.ts": "export const x = 1;",
      },
    }),
    /undeclared runtime owner edge: storage -> command/,
  );
});

test("a createRequire load through a named constant is the same edge", () => {
  refused(
    run({
      files: {
        "storage/sqlite-store.ts":
          'import { createRequire } from "node:module"; const TARGET = "../command/b.js"; export const m = createRequire(import.meta.url)(TARGET);',
        "command/b.ts": "export const x = 1;",
      },
    }),
    /undeclared runtime owner edge: storage -> command/,
  );
});

test("a createRequire load of a name that is not a constant string fails", () => {
  refused(
    run({
      files: {
        "storage/sqlite-store.ts":
          'import { createRequire } from "node:module"; const name = ["x"].join(""); export const m = createRequire(import.meta.url)(name);',
      },
    }),
    /unresolved createRequire import/,
  );
});

test("a createRequire that is renamed or not called at once fails", () => {
  for (const [source, pattern] of [
    [
      'import { createRequire as load } from "node:module"; export const m = load(import.meta.url)("x");',
      /unsupported renamed createRequire/,
    ],
    [
      'import { createRequire } from "node:module"; const r = createRequire(import.meta.url); export const m = r("x");',
      /unsupported createRequire form/,
    ],
    [
      'import * as m from "node:module"; export const x = m.createRequire;',
      /unsupported node:module import form/,
    ],
  ])
    refused(run({ files: { "storage/sqlite-store.ts": source } }), pattern);
});

test("a require call fails", () => {
  refused(
    run({
      files: {
        "storage/sqlite-store.ts": 'export const m = require("../command/b.js");',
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
