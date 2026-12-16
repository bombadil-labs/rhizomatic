// The isolation boundary: the inner command refuses to start on the host, and the outer command's
// forced timeout still removes the run directory and leaves no process behind.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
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
  assert.match(run.stdout, /run 1 default: FAIL exit=\S+ signal=\S+ timedOut=true forced=\S+ hung=true processesAtDeadline=[1-9]\d* /);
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
      assert.match(output, /run 1 default: FAIL .*timedOut=false .*hung=true/);
      assert.match(output, /cleanup: directory removed=true leftover processes=0/);
      assert.doesNotMatch(output, /run 2 /);
      assert.equal(output.match(/^run /gm)?.length, 1, "one run started");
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

/** Host PIDs whose command line names `path`. */
function naming(path: string): number[] {
  const found: number[] = [];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      if (readFileSync(`/proc/${entry}/cmdline`, "utf8").includes(path)) found.push(Number(entry));
    } catch {
      // The process ended while being read.
    }
  }
  return found;
}

/**
 * Runs the outer Node process directly, in its own process group, with a private TMPDIR parent
 * and a report file outside it. `close` decides when to close the read end of its stdout.
 * Bounded: the group is killed in every case, and the parent is checked, then removed.
 */
async function brokenPipe(
  args: readonly string[],
  close: (output: string) => boolean,
): Promise<{ code: number | null; output: string; results: { ok: boolean; hung: boolean; timedOut: boolean; cleanup: { removed: boolean; leftoverProcesses: number } }[]; parent: string[]; processes: number[] }> {
  const parent = mkdtempSync(join(tmpdir(), "pds-pipe-"));
  const reports = mkdtempSync(join(tmpdir(), "pds-pipe-report-"));
  const reportPath = join(reports, "report.json");
  const child = spawn(process.execPath, ["--max-old-space-size=512", src("outer.ts"), ...args, "--report", reportPath], {
    env: { TMPDIR: parent },
    detached: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  let output = "";
  let closed = false;
  const check = (): void => {
    if (!closed && close(output)) {
      closed = true;
      child.stdout.destroy();
    }
  };
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    output += chunk;
    check();
  });
  check();
  try {
    const [code] = (await once(child, "close")) as [number | null];
    assert.ok(closed, "the reader closed its end");
    const results = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, "utf8")) : [];
    return { code, output, results, parent: readdirSync(parent), processes: naming(parent) };
  } finally {
    if (child.pid !== undefined) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    rmSync(parent, { recursive: true, force: true });
    rmSync(reports, { recursive: true, force: true });
  }
}

test("a pipe broken before a later run cancels it, removes its directory and starts no further run", { timeout: 120_000 }, async () => {
  // Close after the first summary. The second run's first write (HANGING) then fails.
  const r = await brokenPipe(["--hang", "--runs", "3", "--timeout-ms", "15000"], (out) => /cleanup: [^\n]*\n/.test(out));
  // Nothing of the cancelled run remains: no directory, no process.
  assert.deepEqual(r.parent, [], "no run directory left behind");
  assert.deepEqual(r.processes, [], "no process left behind");
  assert.equal(r.code, 1);
  assert.match(r.output, /run 1 default: FAIL .*timedOut=true .*hung=true/);
  assert.equal(r.results.length, 2, "no third run");
  assert.deepEqual([r.results[1]!.hung, r.results[1]!.timedOut], [true, false]);
  for (const result of r.results) assert.deepEqual(result.cleanup, { removed: true, leftoverProcesses: 0 });
});

test("a pipe broken at the final summary of a passing run exits 1", { timeout: 120_000 }, async () => {
  // Close after the default setting's summary. The raised setting then runs, and its summary is
  // the final write.
  const r = await brokenPipe(["--runs", "1"], (out) => /^run 1 default: PASS/m.test(out) && out.endsWith("\n"));
  assert.deepEqual(r.parent, [], "no run directory left behind");
  assert.deepEqual(r.processes, [], "no process left behind");
  assert.equal(r.code, 1, "an output failure is not a success");
  assert.doesNotMatch(r.output, /run 1 raised/);
  assert.equal(r.results.length, 2);
  assert.deepEqual(r.results.map((x) => x.ok), [true, true], "both settings themselves passed");
  for (const result of r.results) assert.deepEqual(result.cleanup, { removed: true, leftoverProcesses: 0 });
});

test("a broken first summary prevents a second service run", { timeout: 120_000 }, async () => {
  const r = await brokenPipe(["--runs", "2"], () => true);
  assert.equal(r.code, 1);
  assert.deepEqual(r.parent, []);
  assert.deepEqual(r.processes, []);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0]!.ok, true);
  assert.deepEqual(r.results[0]!.cleanup, { removed: true, leftoverProcesses: 0 });
});
