// The package surface is the trust boundary: a consumer reaches the files directly under src/ and
// nothing under src/internal/. Internal modules may build and open sealed objects without a check,
// so no public module may hand those functions on. This guards against accident, not attack.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import type { CorrectFieldsView, DiscoverMode, RestrictionCopy as ProgramRestrictionCopy, ScopeCopy as ProgramScopeCopy } from "../src/program.ts";
import type { Link, RestrictionCopy as ReplayRestrictionCopy, ScopeCopy as ReplayScopeCopy } from "../src/replay.ts";

// Type-level check that all five plain data types are importable from the public modules whose functions return them.
type _PublicDataTypes = [CorrectFieldsView, DiscoverMode, ProgramRestrictionCopy, ProgramScopeCopy, Link, ReplayRestrictionCopy, ReplayScopeCopy];
void (null as unknown as _PublicDataTypes);

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const list = (folder: string) => readdirSync(new URL(`../${folder}`, import.meta.url), { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts"));
const load = (path: string): Promise<Record<string, unknown>> => import(new URL(`../${path}`, import.meta.url).href);
const surface = list("src").filter((name) => !name.includes("/") && name !== "cli.ts").map((name) => name.slice(0, -".ts".length));

const coreSurface = ["algebra", "assertion", "at", "author", "coverage", "file", "limits", "program", "replay", "result", "telemetry", "value"];

describe("the package surface", () => {
  test("the exports map lists every public module and nothing internal", async () => {
    const { name, exports, bin } = JSON.parse(read("package.json")) as {
      name: string; exports: Record<string, { types: string; default: string }>; bin: Record<string, string>;
    };
    assert.deepEqual(surface.sort(), [...coreSurface, "store"].sort());
    assert.deepEqual(
      exports,
      Object.fromEntries(surface.sort().map((module) => [
        `./${module}`,
        { types: `./dist/${module}.d.ts`, default: `./dist/${module}.js` },
      ])),
    );
    assert.deepEqual(bin, { rhizomatic: "./dist/cli.js" });
    assert.doesNotMatch(read("src/cli.ts"), /from\s+["']\.\/internal\//, "cli.ts must use public entries only");
    assert.doesNotMatch(read("src/cli/offline.ts"), /from\s+["']\.\.\/internal\//, "cli/offline.ts must use public entries only");
    assert.doesNotMatch(read("src/cli/publish.ts"), /from\s+["']\.\.\/internal\//, "cli/publish.ts must use public entries only");
    for (const path of [
      "internal/value/rep", "internal/value/rep.ts", "internal/value/rep.js",
      "src/internal/value/rep.ts", "dist/internal/value/rep.js",
      "internal/restricted", "internal/ed25519", "internal/proof", "internal/correct-api", "internal/shared-api",
      "internal/store", "internal/store/index", "internal/store/statements", "internal/store/keys",
      "dist/internal/store/index.js",
      "internal/program/encode", "dist/internal/program/encode.js",
      "restricted", "ed25519", "proof", "correct", "shared", "sequence", "demands", "strict", "probe", "standing", "question", "listed",
      "corrections", "fields", "discover",
    ]) {
      await assert.rejects(import(`${name}/${path}`), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
    }
  });

  test("the core modules never transitively import node:sqlite", () => {
    const visited = new Set<string>();
    const stack = coreSurface.map((module) => `src/${module}.ts`);
    while (stack.length > 0) {
      const file = stack.pop()!;
      if (visited.has(file)) continue;
      visited.add(file);
      const source = read(file);
      assert.doesNotMatch(source, /from\s+["']node:sqlite["']/, `${file} must not import node:sqlite`);
      const dir = file.slice(0, file.lastIndexOf("/") + 1);
      for (const [, spec] of source.matchAll(/from\s+["'](\.[^"']+\.ts)["']/g)) {
        const resolved = new URL(spec!, `file:///${dir}`).pathname.slice(1);
        stack.push(resolved);
      }
    }
    assert.ok(visited.size > coreSurface.length);
  });

  test("no public module exports a function that builds or opens an unchecked sealed object", async () => {
    // A sealed class assigns its unchecked constructor and reader to an `export let` of its module.
    const friends = new Map<unknown, string>();
    for (const file of list("src/internal").map((name) => `src/internal/${name}`)) {
      for (const [, name] of read(file).matchAll(/^export let (\w+)/gm)) friends.set((await load(file))[name!], `${file} ${name}`);
    }
    assert.ok(friends.size > 0 && !friends.has(undefined));
    for (const module of surface) {
      for (const [name, value] of Object.entries(await load(`src/${module}.ts`))) {
        assert.ok(!friends.has(value), `src/${module}.ts exports ${name}, which is ${friends.get(value)}`);
        assert.doesNotMatch(name, /^(construct|open|seal)/, `src/${module}.ts exports ${name}`);
      }
    }
  });
});
