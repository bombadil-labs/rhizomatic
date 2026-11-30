// SPEC-19 C-15: a disposable copy of the TypeScript source for a tool test, built from the map in
// package-boundary-scan.mjs. It copies the scanner, the named tools and contract paths, the
// manifest and configurations of each package directory, and each package source root. It links
// node_modules to the install of this checkout. In stage C1 that install holds third-party
// dependencies only; stage C2 links each workspace name to the copy's own package directory.
import { cpSync, mkdirSync, readdirSync, symlinkSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  boundaryCards,
  packageDirectories,
  packageRoots,
  sourcePath,
  tsDirectory,
} from "./package-boundary-scan.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function copySourceTree(scratch, { tools = [], contracts = ["contracts/command"] } = {}) {
  const copy = (path) => {
    mkdirSync(dirname(join(scratch, path)), { recursive: true });
    cpSync(join(root, path), join(scratch, path), { recursive: true });
  };
  const ts = join(root, tsDirectory);
  const directories = [...new Set(Object.values(packageDirectories))].map((d) => join(ts, d));
  for (const path of [
    "tools/package-boundary-scan.mjs",
    ...tools.map((t) => `tools/${t}`),
    ...contracts,
    ...directories.flatMap((dir) =>
      readdirSync(dir)
        .filter((n) => n === "package.json" || /^tsconfig.*\.json$/.test(n))
        .map((n) => relative(root, join(dir, n))),
    ),
    ...new Set(Object.values(packageRoots({ ts })).map((at) => relative(root, at))),
  ])
    copy(path);
  const copied = join(scratch, tsDirectory);
  symlinkSync(join(ts, "node_modules"), join(copied, "node_modules"), "junction");
  const cards = boundaryCards(root);
  return { ts: copied, path: (key) => sourcePath(key, { ts: copied, cards }) };
}
