import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
