// SPEC-19 stage B. tools/check-package-entries.mjs reads the meanings of each name from the
// TypeScript checker. Here the runtime agrees: the loaded aggregate entry points and tier entries
// carry exactly the names that the freeze and the record give a value meaning (PK-10). The
// aggregate's `./store/sqlite` and the store-sqlite entry share one driver module and one
// registry, in either import order, and the import itself registers `sqlite:` (PK-8).

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const contract = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(pkg, "../../contracts", name), "utf8"));
const runtimeNames = async (file: string): Promise<string[]> =>
  Object.keys((await import(pathToFileURL(resolve(pkg, file)).href)) as object).sort();

describe("the value meanings at runtime", () => {
  it("each aggregate entry point loads exactly the values frozen at edca8e9", async () => {
    const frozen = contract("aggregate-surface.json") as {
      surfaces: Record<string, { values: string[] }>;
    };
    const files = {
      ".": "src/index.ts",
      "./node": "src/node.ts",
      "./store/sqlite": "src/store-sqlite.ts",
    };
    for (const [subpath, file] of Object.entries(files))
      expect(await runtimeNames(file), subpath).toEqual(frozen.surfaces[subpath]!.values);
  }, 120_000);

  it("each tier entry loads exactly the values that the record lists", async () => {
    type Part = Record<string, { values: string[] }>;
    const record = contract("package-entries.json") as {
      entries: Record<string, { public: Part; needed: Part }>;
    };
    for (const [entry, row] of Object.entries(record.entries)) {
      const groups = [...Object.values(row.public), ...Object.values(row.needed)];
      expect(await runtimeNames(`src/${entry}`), entry).toEqual(
        groups.flatMap((g) => g.values).sort(),
      );
    }
  }, 120_000);
});

/**
 * In a new process, imports the two SQLite paths in `order`. Right after the first import, a
 * malformed `sqlite:` URL through `openStore` must refuse `invalid-url`, not `unknown-scheme`.
 * Then it opens a store by each path.
 */
function bothPaths(order: readonly string[]): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-"));
  const url = (file: string) => JSON.stringify(pathToFileURL(resolve(pkg, file)).href);
  const script = `
    import assert from "node:assert/strict";
    const first = await import(${url(order[0]!)});
    const store = await import(${url("src/packages/store.ts")});
    const refusal = await store.openStore("sqlite:x").then(() => "opened", (e) => e.code);
    assert.equal(refusal, "invalid-url", "the import did not register sqlite:");
    const second = await import(${url(order[1]!)});
    assert.equal(first.openSqliteStore, second.openSqliteStore, "two driver modules");
    const aggregate = await import(${url("src/index.ts")});
    assert.equal(aggregate.openStore, store.openStore, "two registries");
    const dir = ${JSON.stringify(dir)};
    const direct = await first.openSqliteStore(dir + "/direct.db");
    for (const [name, open] of [["aggregate", aggregate.openStore], ["store", store.openStore]]) {
      const opened = await open("sqlite://" + dir + "/" + name + ".db");
      assert.equal(Object.getPrototypeOf(opened), Object.getPrototypeOf(direct), name);
      await opened.close();
    }
    await direct.close();
    console.log("opened");`;
  try {
    const run = spawnSync(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", script],
      { cwd: pkg, encoding: "utf8", timeout: 120_000 },
    );
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("one SQLite driver and one registry (SPEC-19 PK-8)", () => {
  it.each([
    ["src/store-sqlite.ts", "src/packages/store-sqlite.ts"],
    ["src/packages/store-sqlite.ts", "src/store-sqlite.ts"],
  ])(
    "importing %s registers sqlite:, then %s gives the same driver, and openStore of the aggregate and of the store entry both open it",
    (...order) => {
      const run = bothPaths(order);
      expect(run.output).toContain("opened");
      expect(run.status).toBe(0);
    },
    120_000,
  );
});
