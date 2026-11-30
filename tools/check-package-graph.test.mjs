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

function run({ files, edit }) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-graph-"));
  try {
    const args = [checker];
    if (files) {
      for (const [path, source] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, "src", path)), { recursive: true });
        writeFileSync(join(dir, "src", path), source);
      }
      args.push("--source", join(dir, "src"));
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
    /delta\/a\.ts: no package \(card delta declares none\)/,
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

test("a file that a second card also assigns has two packages and fails", () => {
  refused(
    run({
      edit: (b) =>
        (card(b, "delta").package_files = [
          { file: "storage/sqlite-store.ts", package: "algebra" },
        ]),
    }),
    /storage\/sqlite-store\.ts: two packages/,
  );
});
