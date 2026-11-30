#!/usr/bin/env node
// SPEC-19 C-10: runs the test files of one bucket of contracts/test-packages.json. It checks the
// record first, and it fails unless vitest ran exactly the files of the bucket. From
// implementations/ts: `npm run test:package -- <bucket>`.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { buckets, checkTestPackages, recordPath } from "./check-test-packages.mjs";
import { tsDirectory } from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ts = join(root, tsDirectory);
const bucket = process.argv[2];
if (process.argv.length !== 3 || !buckets.includes(bucket)) {
  console.error(`usage: npm run test:package -- <bucket>, where <bucket> is one of ${buckets.join(", ")}`);
  process.exit(2);
}
const derived = checkTestPackages(JSON.parse(readFileSync(recordPath, "utf8")));
const files = Object.keys(derived)
  .filter((test) => derived[test] === bucket)
  .sort();
if (files.length === 0) throw new Error(`the bucket ${bucket} holds no test file`);
const dir = mkdtempSync(join(tmpdir(), "rhz-test-package-"));
try {
  const report = join(dir, "report.json");
  const run = spawnSync(
    process.execPath,
    [
      join(ts, "node_modules", "vitest", "vitest.mjs"),
      "run",
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${report}`,
      ...files.map((f) => join(ts, f)),
    ],
    { cwd: ts, stdio: "inherit" },
  );
  const result = JSON.parse(readFileSync(report, "utf8"));
  const ran = result.testResults.map((r) => relative(ts, r.name).split(sep).join("/")).sort();
  if (ran.join("\n") !== files.join("\n"))
    throw new Error(
      `vitest ran other files than the bucket ${bucket}: ran ${ran.join(", ")}; the bucket holds ${files.join(", ")}`,
    );
  if (run.status !== 0) process.exit(run.status ?? 1);
  console.log(`Bucket ${bucket}: ${files.length} test files, ${result.numTotalTests} tests.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
