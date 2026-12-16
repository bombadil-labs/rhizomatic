// The isolation boundary: the inner command refuses to start on the host, and the outer command's
// forced timeout still removes the run directory and leaves no process behind.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const src = (name: string): string => fileURLToPath(new URL(`../src/${name}`, import.meta.url));

test("the inner command run directly on the host refuses before starting any service", () => {
  const run = spawnSync(process.execPath, [src("inner.ts"), "/nonexistent-run-directory"], {
    env: {},
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(run.status, 3);
  const line = run.stdout.split("\n").find((l) => l.startsWith("REPORT "));
  assert.ok(line !== undefined);
  const report = JSON.parse(line.slice(7)) as {
    ok: boolean;
    failure: string;
    checks: { name: string; ok: boolean }[];
    isolation: { ok: boolean; reason: string; probe: string };
    startupMs: number | null;
  };
  assert.equal(report.ok, false);
  assert.equal(report.failure, "network isolation check failed: no service started");
  assert.deepEqual(report.checks.map((c) => [c.name, c.ok]), [["isolation", false]]);
  // The outside probe never runs on the host.
  assert.equal(report.isolation.probe, "not run");
  assert.equal(report.startupMs, null);
});

test("the PDS entry point also refuses a direct host invocation before reading settings", () => {
  const run = spawnSync(process.execPath, [src("service.ts")], { env: {}, timeout: 30_000 });
  assert.equal(run.status, 3);
});

test("a forced timeout of a hung run removes its directory and leaves no process", { timeout: 120_000 }, () => {
  const run = spawnSync(process.execPath, [src("outer.ts"), "--hang", "--timeout-ms", "20000"], {
    env: {},
    encoding: "utf8",
    timeout: 90_000,
  });
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /run 1: FAIL exit=\S+ signal=\S+ timedOut=true forced=\S+ hung=true processesAtDeadline=[1-9]\d* /);
  assert.match(run.stdout, /cleanup: directory removed=true leftover processes=0/);
});
