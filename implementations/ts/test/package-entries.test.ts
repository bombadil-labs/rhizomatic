// SPEC-19 PK-8. The aggregate's `./store/sqlite` and the store-sqlite entry share one driver
// module and one registry, in either import order, and the import itself registers `sqlite:`.
// tools/check-package-entries.mjs checks the names of the entries and the aggregate against
// what the build emits.

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * In a new process, imports the two SQLite paths in `order`. Right after the first import, a
 * malformed `sqlite:` URL through `openStore` must refuse `invalid-url`, not `unknown-scheme`.
 * Then it opens a store by each path.
 */
function bothPaths(order: readonly string[]): { status: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "rhz-package-entries-"));
  const url = (module: string) =>
    JSON.stringify(module.startsWith("@") ? module : pathToFileURL(resolve(pkg, module)).href);
  const script = `
    import assert from "node:assert/strict";
    const first = await import(${url(order[0]!)});
    const store = await import(${url("@bombadil/rhizomatic-store")});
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
      ["--conditions=@bombadil/source", "--import", "tsx", "--input-type=module", "-e", script],
      { cwd: pkg, encoding: "utf8", timeout: 120_000 },
    );
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("one SQLite driver and one registry (SPEC-19 PK-8)", () => {
  it.each([
    ["src/store-sqlite.ts", "@bombadil/rhizomatic-store-sqlite"],
    ["@bombadil/rhizomatic-store-sqlite", "src/store-sqlite.ts"],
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
