// The distributed claim-1 corpus and the claim runner command, shared by the slice tests.
// The raw inventory is checked here, before any test projects rows from the corpus.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

export const CORPUS = new URL("../../vectors/alg2/claim.json", import.meta.url);
const RUNNER = fileURLToPath(new URL("./claim-runner.ts", import.meta.url));
const CORPUS_SHA256 = "a4de0f9a17002963621f5f67d4ed2aae66331588e12c053a2ac8a1605c528ce7";
const CORPUS_COUNTS = { body: 47, sign: 4, verify: 19, file: 19, export: 6, receive: 6 };

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export type Row = [string, string, unknown[], unknown];

/** Inventory failures of a distributed corpus: its raw digest, then its six operation counts. */
export function inventoryFailures(raw: Uint8Array): string[] {
  const failures: string[] = [];
  if (sha256(raw) !== CORPUS_SHA256) failures.push("digest");
  const [, rows] = JSON.parse(Buffer.from(raw).toString("utf8")) as [string, Row[]];
  const counts: Record<string, number> = {};
  for (const [, operation] of rows) counts[operation] = (counts[operation] ?? 0) + 1;
  for (const [operation, count] of Object.entries(CORPUS_COUNTS)) {
    if (counts[operation] !== count) failures.push(`${operation} count`);
  }
  if (rows.length !== 101) failures.push("total");
  return failures;
}

export const dir = mkdtempSync(join(tmpdir(), "alg2-claim-"));
after(() => rmSync(dir, { recursive: true, force: true }));
export const write = (name: string, text: string | Uint8Array): string => {
  const path = join(dir, name);
  writeFileSync(path, text);
  return path;
};
export const runner = (...args: string[]) => {
  const run = spawnSync(process.execPath, [RUNNER, ...args], { encoding: "utf8", timeout: 60_000 });
  return { status: run.status, stdout: run.stdout, stderr: run.stderr };
};

export const raw = new Uint8Array(readFileSync(CORPUS));
assert.deepEqual(inventoryFailures(raw), [], "check the distributed inventory before projection");
export const corpusRows = (JSON.parse(Buffer.from(raw).toString("utf8")) as [string, Row[]])[1];
/** A claim-1 suite of the given rows, as the distributed file spells it. */
export const suite = (rows: readonly Row[]): string => `${JSON.stringify(["claim-1", rows])}\n`;
