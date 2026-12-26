// Shared child-process CLI runner and temporary-workspace helpers for tests.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const CLI = fileURLToPath(new URL("../../src/cli.ts", import.meta.url));
export const DEFAULT_CLI_TIMEOUT_MS = 60_000;

export interface CliOptions {
  readonly disableExperimentalWarning?: boolean;
  readonly timeout?: number;
}

export interface CliResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface CliJsonResult {
  readonly json: Record<string, unknown>;
  readonly stdout: string;
  readonly stderr: string;
}

export interface CliSuiteHelper {
  readonly cli: (args: readonly string[], cwd: string) => CliResult;
  readonly cliJson: (args: readonly string[], cwd: string) => CliJsonResult;
  readonly withDir: <T>(fn: (dir: string) => T) => T;
  readonly writeJson: (path: string, data: unknown) => string;
}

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

export function cli(args: readonly string[], cwd: string, opts: CliOptions = {}): CliResult {
  const nodeArgs = opts.disableExperimentalWarning
    ? ["--disable-warning=ExperimentalWarning", CLI, ...args]
    : [CLI, ...args];
  const r = spawnSync(process.execPath, nodeArgs, {
    cwd,
    encoding: "utf8",
    timeout: opts.timeout ?? DEFAULT_CLI_TIMEOUT_MS,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

export function cliJson(args: readonly string[], cwd: string, opts: CliOptions = {}): CliJsonResult {
  const r = cli(args, cwd, opts);
  assert.equal(
    r.status,
    0,
    `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`,
  );
  return {
    json: JSON.parse(r.stdout) as Record<string, unknown>,
    stdout: r.stdout,
    stderr: r.stderr,
  };
}

export function createCliHelper(opts: CliOptions & { readonly dirPrefix?: string } = {}): CliSuiteHelper {
  const prefix = opts.dirPrefix ?? "rhizomatic-cli-";
  const cliOpts: CliOptions = {
    ...(opts.disableExperimentalWarning !== undefined ? { disableExperimentalWarning: opts.disableExperimentalWarning } : {}),
    ...(opts.timeout !== undefined ? { timeout: opts.timeout } : {}),
  };
  return {
    cli: (args, cwd) => cli(args, cwd, cliOpts),
    cliJson: (args, cwd) => cliJson(args, cwd, cliOpts),
    withDir: (fn) => withDir(fn, prefix),
    writeJson,
  };
}
