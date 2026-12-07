// Issue #208: every .lean file under formal/Rhizomatic/ is imported by formal/Rhizomatic.lean.
//   node --test tools/check-lean-imports.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLeanImports, formalDirectory, importsOf, leanFiles } from "./check-lean-imports.mjs";

const tool = join(dirname(fileURLToPath(import.meta.url)), "check-lean-imports.mjs");

// A formal directory in a temporary directory, with the given files.
function tree(files) {
  const dir = mkdtempSync(join(tmpdir(), "lean-imports-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}
const withTree = (files, body) => {
  const dir = tree(files);
  try {
    return body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

test("the real model imports every file under formal/Rhizomatic/", () => {
  const { files, reached } = checkLeanImports(formalDirectory);
  assert.ok(files.length > 0);
  assert.ok(files.every((file) => reached.includes(file)));
});

test("a file that no module imports fails", () =>
  withTree(
    {
      "Rhizomatic.lean": "import Rhizomatic.A\n",
      "Rhizomatic/A.lean": "theorem a : True := trivial\n",
      "Rhizomatic/B.lean": "theorem b : True := trivial\n",
    },
    (dir) =>
      assert.throws(
        () => checkLeanImports(dir),
        /^Error: Rhizomatic\/B\.lean is not imported by Rhizomatic\.lean, directly or through an imported module/,
      ),
  ));

test("a nested file that no module imports fails", () =>
  withTree(
    {
      "Rhizomatic.lean": "import Rhizomatic.A\n",
      "Rhizomatic/A.lean": "theorem a : True := trivial\n",
      "Rhizomatic/Deep/C.lean": "theorem c : True := trivial\n",
    },
    (dir) => assert.throws(() => checkLeanImports(dir), /Rhizomatic\/Deep\/C\.lean is not imported/),
  ));

test("a nested file that an imported module imports passes", () =>
  withTree(
    {
      "Rhizomatic.lean": "-- the root\nimport Lean\nimport Rhizomatic.A\n",
      "Rhizomatic/A.lean": "import Rhizomatic.Deep.C\n\ntheorem a : True := trivial\n",
      "Rhizomatic/Deep/C.lean": "theorem c : True := trivial\n",
    },
    (dir) =>
      assert.deepEqual(checkLeanImports(dir).reached, [
        "Rhizomatic.lean",
        "Rhizomatic/A.lean",
        "Rhizomatic/Deep/C.lean",
      ]),
  ));

test("an import with no file fails", () =>
  withTree({ "Rhizomatic.lean": "import Rhizomatic.Gone\n" }, (dir) =>
    assert.throws(() => checkLeanImports(dir), /the import Rhizomatic\.Gone has no file Rhizomatic\/Gone\.lean/),
  ));

test("the header reader takes comments, module and modifiers, and stops at the first command", () => {
  const text = [
    "/- a block",
    "   comment -/",
    "module",
    "-- a line comment",
    "public import Rhizomatic.A",
    "meta import all Rhizomatic.B -- why",
    "",
    "/-! The module doc. It says: import Rhizomatic.C -/",
    "import Rhizomatic.D",
  ].join("\n");
  assert.deepEqual(importsOf(text), ["Rhizomatic.A", "Rhizomatic.B"]);
});

test("an import line in another form fails", () =>
  assert.throws(() => importsOf("import Rhizomatic.A Rhizomatic.B\n", "X.lean"), /X\.lean:1: cannot read the import line/));

test("only .lean files count, at any depth", () =>
  withTree(
    { "Rhizomatic/A.lean": "", "Rhizomatic/notes.md": "", "Rhizomatic/Deep/B.lean": "" },
    (dir) => assert.deepEqual(leanFiles(dir), ["Rhizomatic/A.lean", "Rhizomatic/Deep/B.lean"]),
  ));

test("the command exits 1 and names the file", () =>
  withTree(
    { "Rhizomatic.lean": "", "Rhizomatic/Stray.lean": "theorem s : True := trivial\n" },
    (dir) => {
      const run = spawnSync(process.execPath, [tool, dir], { encoding: "utf8" });
      assert.equal(run.status, 1);
      assert.match(run.stderr, /Rhizomatic\/Stray\.lean is not imported/);
    },
  ));
