// Shared child-process CLI runner and temporary-workspace helpers for tests.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CLI = fileURLToPath(new URL("../../src/cli.ts", import.meta.url));

export function withDir<T>(fn: (dir: string) => T, prefix = "rhizomatic-cli-"): T {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function writeJson(path: string, data: unknown): string {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  return path;
}

export function createCliHelper({ dirPrefix, disableExperimentalWarning }: {
  dirPrefix: string;
  disableExperimentalWarning?: boolean;
}) {
  const flags = disableExperimentalWarning ? ["--disable-warning=ExperimentalWarning"] : [];

  function cli(args: readonly string[], cwd: string) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [...flags, CLI, ...args], {
      cwd, encoding: "utf8", timeout: 60_000,
    });
    return { status, stdout, stderr };
  }

  function cliJson(args: readonly string[], cwd: string) {
    const { status, stdout, stderr } = cli(args, cwd);
    assert.equal(
      status, 0,
      `expected exit 0 for ${args.join(" ")}, got ${status}\nstderr: ${stderr}\nstdout: ${stdout}`,
    );
    return { json: JSON.parse(stdout) as Record<string, unknown>, stdout, stderr };
  }

  return { cli, cliJson, withDir: <T>(fn: (dir: string) => T) => withDir(fn, dirPrefix), writeJson };
}
