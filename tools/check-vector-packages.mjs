#!/usr/bin/env node
// Check contracts/vector-packages.json, the SPEC-19 §4 record: every vector JSON file has
// exactly one accountable package, and every entry names a file that exists. A run that names a
// TypeScript test file records that file's bucket from contracts/test-packages.json (SPEC-19 C-11),
// and a run of each witness is divided when its program is not that bucket. `--record <file>`
// checks another record.
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { packageTiers } from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packages = Object.keys(packageTiers).filter((p) => p !== "aggregate");
const programs = [...packages, "integration"];
const witnesses = ["ts", "rust", "each", "ts-to-rust", "rust-to-ts", "mixed"];
const backends = ["memory", "sqlite", "none"];
const tsTest = /^implementations\/ts\/(.+\.test\.ts)$/;
export const testBuckets = () =>
  JSON.parse(readFileSync(join(root, "contracts/test-packages.json"), "utf8")).tests;
// A run's bucket: the one bucket of the TypeScript test files that it names, or none.
function checkBucket(file, run, tests) {
  const named = [
    ...new Set(
      (run.at ?? []).flatMap((at) => {
        const test = tsTest.exec(at)?.[1];
        return test === undefined ? [] : [tests[test]];
      }),
    ),
  ];
  const where = `${file}: ${JSON.stringify(run)}`;
  if (named.length > 1 || named.includes(undefined) || named.includes(null))
    throw new Error(`a run names TypeScript test files of other or no buckets: ${where}`);
  if (run.bucket !== named[0])
    throw new Error(
      `a run must record the bucket of its TypeScript test file (${named[0] ?? "none"}): ${where}`,
    );
  if (run.witness === "each" && run.bucket !== undefined && run.program !== undefined && run.program !== run.bucket)
    throw new Error(
      `a run of each witness whose program is not its bucket must be divided into a rust run and a ts run: ${where}`,
    );
}
const isFile = (at) =>
  typeof at === "string" &&
  existsSync(join(root, at)) &&
  statSync(join(root, at)).isFile();
const validAt = (run) =>
  run.status === "existing"
    ? Array.isArray(run.at) && run.at.length > 0 && run.at.every(isFile)
    : run.status === "pending" && run.at === undefined;

export function vectorFiles(dir = join(root, "vectors")) {
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? walk(join(d, e.name))
        : e.name.endsWith(".json")
          ? [relative(root, join(d, e.name)).split(sep).join("/")]
          : [],
    );
  return walk(dir).sort();
}

export function checkVectorPackages(record, files, tests = testBuckets()) {
  if (
    record?.format !== "rhizomatic-vector-packages/1" ||
    !Array.isArray(record.vectors)
  )
    throw new Error("invalid vector package record");
  const named = new Set();
  for (const entry of record.vectors) {
    if (!files.includes(entry.file))
      throw new Error(`vector package entry names a missing file: ${entry.file}`);
    if (named.has(entry.file))
      throw new Error(`vector file has two entries: ${entry.file}`);
    named.add(entry.file);
    if (!packages.includes(entry.package))
      throw new Error(`vector file has no accountable package: ${entry.file}`);
    for (const run of entry.runs ?? []) {
      for (const at of run.at ?? [])
        if (
          typeof at !== "string" ||
          at.includes("\\") ||
          at.split("/").some((part) => ["", ".", ".."].includes(part))
        )
          throw new Error(
            `a run names a path that is not in exact normalized form: ${entry.file}: ${JSON.stringify(at)}`,
          );
    }
    for (const run of entry.runs ?? [])
      if (
        (run.program !== undefined && !programs.includes(run.program)) ||
        (run.witness !== undefined && !witnesses.includes(run.witness)) ||
        (run.backend !== undefined && !backends.includes(run.backend)) ||
        !validAt(run)
      )
        throw new Error(`invalid run for ${entry.file}: ${JSON.stringify(run)}`);
    for (const run of entry.runs ?? []) checkBucket(entry.file, run, tests);
    for (const part of entry.supplies ?? [])
      if (!packages.includes(part.package) || typeof part.part !== "string")
        throw new Error(`invalid supplied part for ${entry.file}`);
  }
  for (const file of files)
    if (!named.has(file))
      throw new Error(`vector file has no accountable package: ${file}`);
}

const main = process.argv[1] && existsSync(process.argv[1]);
if (
  main &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  const index = process.argv.indexOf("--record");
  if (index !== -1 && !process.argv[index + 1])
    throw new Error("missing --record path");
  const record = JSON.parse(
    readFileSync(
      index === -1
        ? join(root, "contracts/vector-packages.json")
        : resolve(process.argv[index + 1]),
      "utf8",
    ),
  );
  const files = vectorFiles();
  checkVectorPackages(record, files);
  console.log(
    `Vector packages green: ${files.length} vector files, each with one accountable package.`,
  );
}
