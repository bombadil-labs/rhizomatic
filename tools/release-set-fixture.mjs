// A test fixture for the release tools: a temporary copy of the six manifests and the lockfile.
// It moves the copy to a fixed version, so no test depends on the version of the live tree.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASE_PACKAGES } from "./release-set.mjs";

export const liveTs = fileURLToPath(new URL("../implementations/ts", import.meta.url));
export const BASE = "1.4.0-next.7";
const NAMES = new Set(RELEASE_PACKAGES.map((p) => p.name));
const FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

export const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
export const editJson = (f, change) => {
  const j = readJson(f);
  change(j);
  writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
};

function pinAll(entry, version) {
  for (const field of FIELDS)
    for (const n of Object.keys(entry[field] ?? {})) if (NAMES.has(n)) entry[field][n] = version;
}

// Rewrites the lockfile as `npm install --package-lock-only` does for a version change.
export const fakeLock = (version) => (dir) =>
  editJson(join(dir, "package-lock.json"), (lock) => {
    lock.version = version;
    for (const p of RELEASE_PACKAGES) {
      const entry = lock.packages[p.dir === "." ? "" : p.dir];
      entry.version = version;
      pinAll(entry, version);
    }
  });

export function setFixtureVersion(dir, version) {
  for (const p of RELEASE_PACKAGES)
    editJson(join(dir, p.dir, "package.json"), (j) => {
      j.version = version;
      pinAll(j, version);
    });
  fakeLock(version)(dir);
}

export function makeFixture(t, version = BASE, prefix = "rhz-release-set-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(liveTs, "package-lock.json"), join(dir, "package-lock.json"));
  for (const p of RELEASE_PACKAGES) {
    mkdirSync(join(dir, p.dir), { recursive: true });
    cpSync(join(liveTs, p.dir, "package.json"), join(dir, p.dir, "package.json"));
  }
  setFixtureVersion(dir, version);
  return dir;
}

export const snapshot = (dir) =>
  new Map(
    [...RELEASE_PACKAGES.map((p) => join(p.dir, "package.json")), "package-lock.json"].map((f) => [
      f,
      readFileSync(join(dir, f), "utf8"),
    ]),
  );
