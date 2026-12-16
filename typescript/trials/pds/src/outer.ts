// The trial command: `npm run trial -- [--runs N] [--report <file>] [--timeout-ms N] [--hang]`.
//
// Each run carries both settings of docs/alg2/2-7-server-size.md, default and then raised, each
// from clean state in its own namespace and directory. The command passes only when every run
// carried both settings and each passed. With --hang only the default setting starts.
//
// For each setting of each run, on the host: create a private temporary directory (mode 0700), start
//   unshare -Urn --fork --pid --kill-child /bin/sh -c '<ip> link set lo up && exec <node> inner.ts <dir> <setting>'
// with an empty environment, and enforce the run limit from outside the namespace: SIGTERM to
// unshare at the deadline, SIGKILL five seconds later. --kill-child makes the kernel kill the
// namespace's first process when unshare dies, and with it every process of the PID namespace.
// After unshare exits, for any reason, remove the directory and look for any process whose
// command line still names it. The namespace isolates the network only: these processes can still
// read and write the owner's files.
//
// Prints a sanitized summary per run. Exits 0 only when every run passed and cleaned up.
//
// Output is part of the run. A failed write to stdout (a reader that went away: EPIPE) cancels
// like a signal: the live run's unshare is killed, its directory is removed, no further run
// starts and the exit code is 1. Each summary write completes, or fails, before the next run
// starts and before the exit code is chosen.

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const NODE_VERSION = "v24.14.0";
const RUN_LIMIT_MS = 5 * 60_000;
const KILL_GRACE_MS = 5_000;
const UNSHARE = "/usr/bin/unshare";
const IP = ["/usr/sbin/ip", "/sbin/ip", "/usr/bin/ip"].find((path) => existsSync(path));
const INNER = fileURLToPath(new URL("./inner.ts", import.meta.url));

interface Options {
  runs: number;
  reportPath: string | null;
  timeoutMs: number;
  hang: boolean;
}

function options(argv: readonly string[]): Options {
  const out: Options = { runs: 1, reportPath: null, timeoutMs: RUN_LIMIT_MS, hang: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--runs") out.runs = Number(argv[++i]);
    else if (arg === "--report") out.reportPath = argv[++i] ?? null;
    else if (arg === "--timeout-ms") out.timeoutMs = Number(argv[++i]);
    else if (arg === "--hang") out.hang = true;
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!Number.isSafeInteger(out.runs) || out.runs < 1) throw new Error("--runs must be a positive integer");
  if (!Number.isSafeInteger(out.timeoutMs) || out.timeoutMs < 1 || out.timeoutMs > RUN_LIMIT_MS) {
    throw new Error("--timeout-ms must be between 1 and 300000");
  }
  return out;
}

/** Host PIDs whose command line names the run directory. */
function leftovers(dir: string): number[] {
  const found: number[] = [];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      if (readFileSync(`/proc/${entry}/cmdline`, "utf8").includes(dir)) found.push(Number(entry));
    } catch {
      // The process ended while being read.
    }
  }
  return found;
}

type Setting = "default" | "raised";
const SETTINGS: readonly Setting[] = ["default", "raised"];

interface RunResult {
  run: number;
  setting: Setting;
  exit: number | null;
  signal: string | null;
  timedOut: boolean;
  forced: boolean;
  atDeadline: number | null;
  /** The namespace reported its services healthy and then held them (--hang). */
  hung: boolean;
  elapsedMs: number;
  cleanup: { removed: boolean; leftoverProcesses: number };
  report: Record<string, unknown> | null;
  /** The last 2 KiB of the namespace's error output, kept only for a failed run. */
  stderr: string;
  ok: boolean;
}

/** Cancellation from a signal or an output failure. Kept for the whole command. */
const stopper = new AbortController();
let outputFailed = false;

/** Writes to stdout and waits for the write to finish. A failure cancels everything. */
function output(text: string): Promise<boolean> {
  if (outputFailed) return Promise.resolve(false);
  return new Promise((resolve) => {
    process.stdout.write(text, (error) => {
      if (error) {
        outputFailed = true;
        stopper.abort();
      }
      resolve(!error);
    });
  });
}

async function run(index: number, setting: Setting, opts: Options, stop: AbortSignal): Promise<RunResult> {
  if (IP === undefined) throw new Error("ip(8) not found");
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-pds-trial-"));
  const started = Date.now();
  const script = '"$0" link set lo up && exec "$1" --max-old-space-size=768 "$2" "$3" $4';
  const child = spawn(
    UNSHARE,
    ["-Urn", "--fork", "--pid", "--kill-child", "--", "/bin/sh", "-c", script, IP, process.execPath, INNER, dir, opts.hang ? "--hang" : setting],
    { env: {}, stdio: ["ignore", "pipe", "pipe"] },
  );
  let stdout = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    // Only the REPORT line is kept; the bound keeps a misbehaving child from growing this.
    if (stdout.length < 4 * 1_048_576) stdout += chunk;
    // A test may interrupt the live services once both have started.
    if (opts.hang && stdout === "HANGING\n") void output("HANGING\n");
  });
  let stderr = "";
  // A missing or unusable unshare emits error followed by close. Keep
  // waiting for close so the same cleanup runs even if no child started.
  child.on("error", (error: NodeJS.ErrnoException) => {
    stderr = `unshare failed (${error.code ?? "unknown"})`;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    // unshare, sh and the inner process write no secret. The PDS's own output never reaches here.
    stderr = (stderr + chunk).slice(-2048);
  });

  let timedOut = false;
  let forced = false;
  /** Processes naming the run directory when the deadline fired: what the kill had to stop. */
  let atDeadline: number | null = null;
  let killTimer: NodeJS.Timeout | undefined;
  const deadline = setTimeout(() => {
    timedOut = true;
    atDeadline = leftovers(dir).length;
    child.kill("SIGTERM");
    killTimer = setTimeout(() => {
      forced = true;
      child.kill("SIGKILL");
    }, KILL_GRACE_MS);
  }, opts.timeoutMs);
  const onSignal = (): void => {
    child.kill("SIGKILL");
  };
  stop.addEventListener("abort", onSignal, { once: true });

  const [exit, signal] = await new Promise<[number | null, NodeJS.Signals | null]>((resolve) =>
    child.once("close", (code, sig) => resolve([code, sig])),
  );
  clearTimeout(deadline);
  clearTimeout(killTimer);
  stop.removeEventListener("abort", onSignal);

  // Let the kernel finish tearing down the PID namespace, then clean up and look again.
  let remaining = leftovers(dir);
  for (let i = 0; i < 20 && remaining.length > 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    remaining = leftovers(dir);
  }
  rmSync(dir, { recursive: true, force: true });
  const removed = !existsSync(dir);

  const line = stdout.split("\n").find((l) => l.startsWith("REPORT "));
  let report: Record<string, unknown> | null = null;
  if (line !== undefined) {
    try {
      report = JSON.parse(line.slice("REPORT ".length)) as Record<string, unknown>;
    } catch {
      report = null;
    }
  }
  const ok =
    !stop.aborted && exit === 0 && !timedOut && report?.["ok"] === true && report?.["setting"] === setting && removed && remaining.length === 0;
  return {
    run: index,
    setting,
    exit,
    signal,
    timedOut,
    forced,
    atDeadline,
    hung: stdout.includes("HANGING\n"),
    elapsedMs: Date.now() - started,
    cleanup: { removed, leftoverProcesses: remaining.length },
    report,
    stderr: ok ? "" : stderr,
    ok,
  };
}

function summary(result: RunResult): string {
  const r = result.report as { checks?: { name: string; ok: boolean; detail?: string }[]; failure?: string | null; effectiveUploadLimit?: number | null } | null;
  const lines = [
    `run ${result.run} ${result.setting}: ${result.ok ? "PASS" : "FAIL"} exit=${result.exit} signal=${result.signal} timedOut=${result.timedOut} forced=${result.forced} hung=${result.hung} processesAtDeadline=${result.atDeadline} elapsedMs=${result.elapsedMs}`,
    `  cleanup: directory removed=${result.cleanup.removed} leftover processes=${result.cleanup.leftoverProcesses}`,
    `  effective upload limit: ${r?.effectiveUploadLimit ?? "-"}`,
  ];
  for (const c of r?.checks ?? []) lines.push(`  ${c.ok ? "ok  " : "FAIL"} ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
  if (r?.failure) lines.push(`  failure: ${r.failure}`);
  if (r === null) lines.push("  no report from the namespace");
  if (result.stderr !== "") lines.push(`  stderr: ${result.stderr.trim().split("\n").slice(-8).join("\n          ")}`);
  return lines.join("\n");
}

async function main(): Promise<number> {
  if (process.version !== NODE_VERSION) {
    process.stderr.write(`the trial runs on Node ${NODE_VERSION}, not ${process.version}\n`);
    return 2;
  }
  const opts = options(process.argv.slice(2));
  const results: RunResult[] = [];
  // Keep the handlers installed through teardown and between runs.
  const stop = stopper;
  const interrupt = (): void => stop.abort();
  // A write error is also emitted as an event; handle it here instead of crashing mid-run.
  process.stdout.on("error", () => {
    outputFailed = true;
    stop.abort();
  });
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const signal of signals) process.on(signal, interrupt);
  try {
    for (let i = 1; i <= opts.runs && !stop.signal.aborted; i += 1) {
      for (const setting of opts.hang ? SETTINGS.slice(0, 1) : SETTINGS) {
        if (stop.signal.aborted) break;
        const result = await run(i, setting, opts, stop.signal);
        results.push(result);
        await output(`${summary(result)}\n`);
      }
    }
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
  }
  if (opts.reportPath !== null) writeFileSync(opts.reportPath, `${JSON.stringify(results, null, 2)}\n`);
  // Both settings must have run, and passed, in every run.
  const complete = Array.from({ length: opts.runs }, (_, i) =>
    SETTINGS.every((setting) => results.some((r) => r.run === i + 1 && r.setting === setting && r.ok)),
  ).every(Boolean);
  return !outputFailed && !stop.signal.aborted && complete && results.every((r) => r.ok) ? 0 : 1;
}

process.exitCode = await main();
