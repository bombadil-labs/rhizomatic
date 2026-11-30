import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkVectorPackages, vectorFiles } from "./check-vector-packages.mjs";

const record = () =>
  JSON.parse(
    readFileSync(new URL("../contracts/vector-packages.json", import.meta.url)),
  );

test("the real record gives every vector file one accountable package", () => {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./check-vector-packages.mjs", import.meta.url))],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Vector packages green: \d+ vector files/);
});

test("a vector file with no entry fails", () => {
  assert.throws(
    () =>
      checkVectorPackages(record(), [
        ...vectorFiles(),
        "vectors/store/planted.json",
      ]),
    /vector file has no accountable package: vectors\/store\/planted\.json/,
  );
});

test("an entry with no package fails", () => {
  const r = record();
  delete r.vectors[0].package;
  assert.throws(
    () => checkVectorPackages(r, vectorFiles()),
    /vector file has no accountable package/,
  );
});

test("an entry that names a missing file fails", () => {
  const r = record();
  r.vectors.push({ file: "vectors/store/missing.json", package: "store" });
  assert.throws(
    () => checkVectorPackages(r, vectorFiles()),
    /vector package entry names a missing file: vectors\/store\/missing\.json/,
  );
});

test("a vector file with two entries fails", () => {
  const r = record();
  r.vectors.push({ ...r.vectors[0] });
  assert.throws(
    () => checkVectorPackages(r, vectorFiles()),
    /vector file has two entries/,
  );
});

const tool = fileURLToPath(new URL("./check-vector-packages.mjs", import.meta.url));

function cli(edit, link = false) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-vector-packages-"));
  try {
    const r = record();
    edit(r);
    writeFileSync(join(dir, "record.json"), JSON.stringify(r));
    let path = tool;
    if (link) {
      path = join(dir, "check.mjs");
      symlinkSync(tool, path);
    }
    return spawnSync(
      process.execPath,
      [path, "--record", join(dir, "record.json")],
      { encoding: "utf8" },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const unassign = (r) =>
  (r.vectors = r.vectors.filter((v) => v.file !== "vectors/store/rounds.json"));

test("the command refuses a record with one vector file unassigned", () => {
  const result = cli(unassign);
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /vector file has no accountable package: vectors\/store\/rounds\.json/,
  );
});

test("the command refuses the same record when it is run through a symlink", () => {
  const result = cli(unassign, true);
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(
    result.stderr,
    /vector file has no accountable package: vectors\/store\/rounds\.json/,
  );
});

const existingRun = (r) =>
  r.vectors
    .find((v) => v.file === "vectors/command/execution.json")
    .runs.find((x) => x.status === "existing");

test("an existing run must name at least one test or tool file that exists", () => {
  for (const at of [
    undefined,
    [],
    ["tools"],
    [""],
    ["tools/no-such-tool.mjs"],
    ["tools/check-vector-packages.mjs", "tools"],
  ]) {
    const r = record();
    if (at === undefined) delete existingRun(r).at;
    else existingRun(r).at = at;
    assert.throws(
      () => checkVectorPackages(r, vectorFiles()),
      /invalid run for vectors\/command\/execution\.json/,
      JSON.stringify(at),
    );
  }
});

test("a pending run that names a file fails", () => {
  const r = record();
  const pending = r.vectors
    .flatMap((v) => v.runs ?? [])
    .find((x) => x.status === "pending");
  pending.at = ["tools/check-vector-packages.mjs"];
  assert.throws(() => checkVectorPackages(r, vectorFiles()), /invalid run for/);
});

test("a pending run with an empty at fails", () => {
  const r = record();
  r.vectors
    .flatMap((v) => v.runs ?? [])
    .find((x) => x.status === "pending").at = [];
  assert.throws(() => checkVectorPackages(r, vectorFiles()), /invalid run for/);
});

test("a run with no status fails even when its at is valid", () => {
  const r = record();
  delete existingRun(r).status;
  assert.throws(() => checkVectorPackages(r, vectorFiles()), /invalid run for/);
});

test("a run with no status fails", () => {
  const r = record();
  const run = existingRun(r);
  delete run.status;
  delete run.at;
  assert.throws(() => checkVectorPackages(r, vectorFiles()), /invalid run for/);
});
