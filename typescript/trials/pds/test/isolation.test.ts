// The isolation boundary: the inner command refuses to start on the host, and the outer command's
// forced timeout still removes the run directory and leaves no process behind.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  test(signal + " cleans up a live run and cancels the second run", { timeout: 60_000 }, async () => {
    const parent = mkdtempSync(join(tmpdir(), "pds-interrupt-"));
    const child = spawn(process.execPath, [src("outer.ts"), "--hang", "--runs", "2", "--timeout-ms", "15000"], {
      env: { TMPDIR: parent },
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    let output = "";
    let sent = false;
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
      if (!sent && output.includes("HANGING\n")) sent = child.kill(signal);
    });
    try {
      const [code] = await once(child, "close");
      assert.ok(sent, "services started before interruption");
      assert.equal(code, 1);
      assert.match(output, /run 1: FAIL .*timedOut=false .*hung=true/);
      assert.match(output, /cleanup: directory removed=true leftover processes=0/);
      assert.doesNotMatch(output, /run 2:/);
      assert.deepEqual(readdirSync(parent), []);
    } finally {
      // Even if the handler regresses, contain the test's detached process group.
      if (child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
        }
      }
      rmSync(parent, { recursive: true, force: true });
    }
  });
}
