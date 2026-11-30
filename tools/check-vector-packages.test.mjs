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
      /invalid run for vectors\/command\/execution\.json|a run names a path that is not in exact normalized form: vectors\/command\/execution\.json/,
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

const runOf = (r, file, test) =>
  r.vectors.find((v) => v.file === file).runs.find(test);

test("a run that names a TypeScript test file records that file's bucket (C-11)", () => {
  for (const [edit, pattern] of [
    [(run) => delete run.bucket, /must record the bucket of its TypeScript test file \(integration\)/],
    [(run) => (run.bucket = "store-sqlite"), /must record the bucket of its TypeScript test file \(integration\)/],
  ]) {
    const r = record();
    edit(runOf(r, "vectors/store/scope.json", (run) => run.backend === "sqlite"));
    assert.throws(() => checkVectorPackages(r, vectorFiles()), pattern);
  }
  const r = record();
  runOf(r, "vectors/command/execution.json", () => true).bucket = "command";
  assert.throws(
    () => checkVectorPackages(r, vectorFiles()),
    /must record the bucket of its TypeScript test file \(none\)/,
  );
});

test("a run of each witness whose program is not its bucket must be divided (C-11)", () => {
  const r = record();
  const digest = r.vectors.find((v) => v.file === "vectors/store/digest.json");
  const rust = digest.runs.find((run) => run.witness === "rust");
  const ts = digest.runs.find((run) => run.witness === "ts" && run.backend === "memory");
  digest.runs = digest.runs.filter((run) => run !== ts);
  Object.assign(rust, { witness: "each", bucket: ts.bucket, at: [...ts.at, ...rust.at] });
  assert.throws(
    () => checkVectorPackages(r, vectorFiles()),
    /a run of each witness whose program is not its bucket must be divided/,
  );
});

test("a run path that is not in exact normalized form fails, whatever its bucket", () => {
  for (const spell of [(p) => `./${p}`, (p) => p.replace("test/", "test//"), (p) => p.replace("ts/test", "ts/x/../test"), (p) => p.replaceAll("/", "\\")])
    for (const keep of [true, false]) {
      const r = record();
      const run = r.vectors
        .find((v) => v.file === "vectors/store/digest.json")
        .runs.find((x) => x.witness === "ts" && x.backend === "memory");
      run.at = run.at.map(spell);
      if (!keep) delete run.bucket;
      assert.throws(() => checkVectorPackages(r, vectorFiles()), /a run names a path that is not in exact normalized form/);
    }
});
