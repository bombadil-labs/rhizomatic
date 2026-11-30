// SPEC-19 stage B. The aggregate keeps the runtime and type names of its three entry points at
// the revision before the split (PK-10). Each tier entry exports at runtime exactly the values
// that contracts/package-entries.json lists, and types for the rest (the text check is
// tools/check-package-entries.mjs). The aggregate's `./store/sqlite` and the store-sqlite entry
// share one driver module and one registry, in either import order (PK-8).

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { AGGREGATE_ENTRIES, surfacesOf, type Surface } from "../tools/package-surface.js";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const contract = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(pkg, "../../contracts", name), "utf8"));

describe("the aggregate's surfaces (SPEC-19 PK-10)", () => {
  it("the runtime and type names of ., ./node and ./store/sqlite equal those frozen at edca8e9", async () => {
    const frozen = contract("aggregate-surface.json") as { surfaces: Record<string, Surface> };
    const live = await surfacesOf(Object.values(AGGREGATE_ENTRIES));
    const bySubpath = Object.fromEntries(
      Object.entries(AGGREGATE_ENTRIES).map(([subpath, file]) => [subpath, live[file]]),
    );
    expect(bySubpath).toEqual(frozen.surfaces);
  }, 120_000);
});

describe("the tier entries", () => {
  it("each entry's runtime and type names are the values and types that the record lists", async () => {
    type Kinds = { values?: string[]; types?: string[] };
    type Row = { public: Record<string, Kinds>; needed: Record<string, Kinds> };
    const record = contract("package-entries.json") as { entries: Record<string, Row> };
    const files = Object.keys(record.entries).map((entry) => `src/${entry}`);
    const live = await surfacesOf(files);
    for (const [entry, row] of Object.entries(record.entries)) {
      const groups = [...Object.values(row.public), ...Object.values(row.needed)];
      expect(live[`src/${entry}`], entry).toEqual({
        values: groups.flatMap((g) => g.values ?? []).sort(),
        types: groups.flatMap((g) => g.types ?? []).sort(),
      });
    }
  }, 120_000);
});

/** Imports the two SQLite paths in `order` in a new process, then opens a store by each path. */
function bothPaths(order: readonly string[]): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-"));
  const url = (file: string) => JSON.stringify(pathToFileURL(resolve(pkg, file)).href);
  const script = `
    import assert from "node:assert/strict";
    const [first, second] = [await import(${url(order[0]!)}), await import(${url(order[1]!)})];
    assert.equal(first.openSqliteStore, second.openSqliteStore, "two driver modules");
    const aggregate = await import(${url("src/index.ts")});
    const store = await import(${url("src/packages/store.ts")});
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
    "importing %s, then %s, gives one driver, and openStore of the aggregate and of the store entry both open it",
    (...order) => {
      const run = bothPaths(order);
      expect(run.output).toContain("opened");
      expect(run.status).toBe(0);
    },
    120_000,
  );
});
