#!/usr/bin/env node
// Check contracts/vector-packages.json, the SPEC-19 §4 record: every vector JSON file has
// exactly one accountable package, and every entry names a file that exists.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { packageTiers } from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packages = Object.keys(packageTiers).filter((p) => p !== "aggregate");
const programs = [...packages, "integration"];
const witnesses = ["ts", "rust", "each"];
const backends = ["memory", "sqlite", "none"];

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

export function checkVectorPackages(record, files) {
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
    for (const run of entry.runs ?? [])
      if (
        (run.program !== undefined && !programs.includes(run.program)) ||
        (run.witness !== undefined && !witnesses.includes(run.witness)) ||
        (run.backend !== undefined && !backends.includes(run.backend))
      )
        throw new Error(`invalid run for ${entry.file}: ${JSON.stringify(run)}`);
    for (const part of entry.supplies ?? [])
      if (!packages.includes(part.package) || typeof part.part !== "string")
        throw new Error(`invalid supplied part for ${entry.file}`);
  }
  for (const file of files)
    if (!named.has(file))
      throw new Error(`vector file has no accountable package: ${file}`);
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const record = JSON.parse(
    readFileSync(join(root, "contracts/vector-packages.json"), "utf8"),
  );
  const files = vectorFiles();
  checkVectorPackages(record, files);
  console.log(
    `Vector packages green: ${files.length} vector files, each with one accountable package.`,
  );
}
