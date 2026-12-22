// The modules under src/internal/value/ export functions that build a Value, a checked plan or a run
// from parts they do not check: construct, open and the make* and open* friends. The language cannot
// keep those private to the folder, so this test does. src/value.ts is the only way in.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, "src");
const FOLDER = join(SRC, "internal", "value");
const DOOR = join(SRC, "value.ts");
const inside = (path: string) => path === FOLDER || path.startsWith(FOLDER + sep);

/** Every quoted path in the code of one file that names the folder or a module in it. A path is read
 * from the file's own folder, as an import is, and from src/, as the tests that build a URL do. */
function reaches(file: string, text: string): string[] {
  const code = text.replace(/\/\*.*?\*\//g, "").split("\n").filter((line) => !/^\s*(\/\/|\/?\*)/.test(line)).join("\n");
  const quoted = [...code.matchAll(/["'`]([^"'`\s]*\/[^"'`\s]*)(?=["'`])/g)].map((m) => m[1]!);
  return quoted.filter((path) => inside(resolve(dirname(file), path)) || inside(resolve(SRC, path)));
}

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sources(path);
    return /\.[cm]?[jt]s$/.test(entry.name) ? [path] : [];
  });
}

describe("src/internal/value/ is private to src/value.ts", () => {
  const files = ["src", "test", "trials"].flatMap((name) => sources(join(ROOT, name)));

  test("no other file under src, test or trials imports a module of the folder", () => {
    const outside = files.filter((file) => !inside(file) && file !== DOOR && file !== fileURLToPath(import.meta.url));
    assert.ok(outside.length > 0);
    const found = outside.flatMap((file) => reaches(file, readFileSync(file, "utf8")).map((path) => `${relative(ROOT, file)}: ${path}`));
    assert.deepEqual(found, [], "import from src/value.ts instead");
  });

  test("the check sees each way to write such an import", () => {
    assert.ok(files.filter(inside).length > 0);
    assert.ok(reaches(DOOR, readFileSync(DOOR, "utf8")).length > 0);
    const cases: [file: string, line: string][] = [
      ["src/request.ts", 'import { open } from "./internal/value/rep.ts";'],
      ["src/internal/root.ts", "import type { P } from './value/rep.ts';"],
      ["src/internal/root.ts", 'import "./value/rep.ts";'],
      ["src/internal/root.ts", '/* the representation */ import "./value/rep.ts";'],
      ["src/internal/root.ts", '} from "./wire/../value/plan.ts";'],
      ["src/internal/root.ts", 'export * from "../internal/value/plan.ts";'],
      ["test/a.test.ts", 'const { construct } = await import("../src/internal/value/rep.ts");'],
      ["test/helpers/a.ts", 'type V = import("../../src/internal/value/rep.ts").P;'],
      ["test/a.test.ts", "const load = new URL(`../src/internal/value/${name}.ts`, import.meta.url);"],
      ["test/a.test.ts", 'load("internal/value/rep");'],
      ["trials/handoff/one.ts", 'import { open } from "../../src/internal/value/rep.ts";'],
    ];
    for (const [file, line] of cases) assert.equal(reaches(join(ROOT, file), line).length, 1, line);
    const allowed: [file: string, line: string][] = [
      ["src/request.ts", 'import { makeValue } from "./value.ts";'],
      ["src/internal/root.ts", 'import { ItemWriter } from "./wire.ts";'],
      ["src/internal/root.ts", '// "./value/rep.ts" holds the representation.'],
      ["test/a.test.ts", 'import { bool } from "./internal/value-types.ts";'],
    ];
    for (const [file, line] of allowed) assert.deepEqual(reaches(join(ROOT, file), line), [], line);
  });
});
