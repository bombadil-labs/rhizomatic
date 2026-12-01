// The package root never loads `better-sqlite3` (SPEC-18 proposal §9; slice 4 plan S4-1). It is an
// optional peer dependency behind the subpath `./store/sqlite`, so a host or a browser bundle
// without it still loads the root, and the subpath names the package to install. Each case runs
// the TypeScript sources in a new Node process whose module resolver refuses `better-sqlite3`,
// for `import` and for `require` alike.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import type { ArrivalSeq, Entity, Head, Id } from "../src/index.js";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const REGISTER = `data:text/javascript,${encodeURIComponent(
  `import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "better-sqlite3")
      throw Object.assign(new Error("better-sqlite3 is not installed"), { code: "MODULE_NOT_FOUND" });
    return next(specifier, context);
  },
});`,
)}`;

/**
 * Imports one module in a process where `better-sqlite3` cannot be resolved: a tier package by
 * its name, which the `@bombadil/source` condition resolves to its source, or an aggregate file by its path.
 */
function load(module: string): { status: number | null; output: string } {
  const url = module.startsWith("@") ? module : pathToFileURL(resolve(pkg, module)).href;
  const run = spawnSync(
    process.execPath,
    [
      "--conditions=@bombadil/source",
      "--import",
      "tsx",
      "--import",
      REGISTER,
      "--input-type=module",
      "-e",
      `try { await import(${JSON.stringify(url)}); console.log("loaded"); } catch (error) { console.log(error.message); console.log("cause:", error.cause?.code); process.exit(1); }`,
    ],
    { cwd: pkg, encoding: "utf8", timeout: 120_000 },
  );
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

describe("the package root without better-sqlite3", () => {
  it("loads", () => {
    const root = load("src/index.ts");
    expect(root.output).toContain("loaded");
    expect(root.status).toBe(0);
  }, 120_000);

  it.each([
    "@bombadil/rhizomatic-algebra",
    "@bombadil/rhizomatic-algebra/internal",
    "@bombadil/rhizomatic-store",
    "@bombadil/rhizomatic-store/internal",
    "@bombadil/rhizomatic-store/driver",
    "@bombadil/rhizomatic-peer",
    "@bombadil/rhizomatic-peer/internal",
    "@bombadil/rhizomatic-command",
  ])(
    "the tier entry %s loads (SPEC-19 PK-4)",
    (entry) => {
      const loaded = load(entry);
      expect(loaded.output).toContain("loaded");
      expect(loaded.status).toBe(0);
    },
    120_000,
  );

  it.each(["src/store-sqlite.ts", "@bombadil/rhizomatic-store-sqlite"])(
    "the SQLite entry %s does not: its error names better-sqlite3 and npm install, with the resolver's error as its cause",
    (entry) => {
      const sqlite = load(entry);
      expect(sqlite.output).toContain(
        "The SQLite store, @bombadil/rhizomatic-store-sqlite or @bombadil/rhizomatic/store/sqlite, needs the package better-sqlite3.",
      );
      expect(sqlite.output).toContain("npm install better-sqlite3");
      expect(sqlite.output).toContain("cause: MODULE_NOT_FOUND");
      expect(sqlite.status).not.toBe(0);
    },
    120_000,
  );

  it("the package exports the SQLite store at ./store/sqlite only, and depends on it optionally", () => {
    const manifest = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8")) as {
      exports: Record<string, { default: string }>;
      dependencies: Record<string, string>;
      peerDependencies: Record<string, string>;
      peerDependenciesMeta: Record<string, { optional?: boolean }>;
    };
    expect(manifest.exports["./store/sqlite"]?.default).toBe("./dist/store-sqlite.js");
    expect(manifest.dependencies["better-sqlite3"]).toBeUndefined();
    expect(manifest.peerDependencies["better-sqlite3"]).toBeDefined();
    expect(manifest.peerDependenciesMeta["better-sqlite3"]?.optional).toBe(true);
  });
});

describe("the package root exports the store's id types", () => {
  it("Id, Entity, Head and ArrivalSeq name the types of a member's id, an anchor, a head and an arrival sequence (npm run typecheck fails without them)", () => {
    const member: { id: Id; entity: Entity; head: Head; sequence: ArrivalSeq } = {
      id: "id",
      entity: "entity",
      head: "head",
      sequence: 1,
    };
    expect(member).toEqual({ id: "id", entity: "entity", head: "head", sequence: 1 });
  });
});
