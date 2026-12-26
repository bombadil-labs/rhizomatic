// Spawns fresh-process symbolic collision and cycle checks with coverage inheritance.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const PROGRAM_CHILD = fileURLToPath(new URL("./symbolic-program-child.ts", import.meta.url));
const RESOLVE_CHILD = fileURLToPath(new URL("./symbolic-resolve-child.ts", import.meta.url));

function runChild(script: string, args: string[]): unknown {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", script, ...args], {
    encoding: "utf8",
    timeout: 120_000,
    killSignal: "SIGKILL",
    maxBuffer: 1 << 20,
    env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=1000" },
  });
  assert.deepEqual([r.error, r.signal, r.status, r.stderr], [undefined, null, 0, ""], r.stderr);
  return JSON.parse(r.stdout);
}

export function runSymbolicResolveCycle(): void {
  assert.deepEqual(runChild(RESOLVE_CHILD, []), { ok: true });
}

export function runSymbolicProgramCase(name: string): unknown {
  return runChild(PROGRAM_CHILD, [name]);
}
