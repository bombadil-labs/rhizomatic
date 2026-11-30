// SPEC-19 C-15: a disposable copy of the TypeScript source for a tool test, built from the map in
// package-boundary-scan.mjs. It copies the scanner, the named tools and contract paths, the
// manifest and configurations of each package directory, and each package source root. It links
// node_modules to the install of this checkout. In stage C1 that install holds third-party
// dependencies only; stage C2 links each workspace name to the copy's own package directory.
import { cpSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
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

// A fixture TypeScript directory in the layout of the map. Each file is given by its key and is
// written where the map, with the cards in effect, puts that key; a key that the map cannot place
// goes under the aggregate's root, where the check meets it. A relative specifier is written as if
// every key sat under one root; when it names a key of the fixture, it is rewritten to the
// physical relative path between the two files.
export function placeSources(dir, files, cards) {
  const where = (key) => {
    try {
      return sourcePath(key, { ts: dir, cards });
    } catch {
      return join(dir, "src", ...key.split("/"));
    }
  };
  for (const [key, source] of Object.entries(files)) {
    const at = where(key);
    const text = source.replace(/(["'`])(\.\.?\/[\w./-]*?)\.js\1/g, (all, quote, spec) => {
      const target = posix.join(posix.dirname(key), spec) + ".ts";
      if (!Object.hasOwn(files, target)) return all;
      let path = relative(dirname(at), where(target)).split(sep).join("/");
      if (!path.startsWith(".")) path = `./${path}`;
      return `${quote}${path.replace(/\.ts$/, ".js")}${quote}`;
    });
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, text);
  }
}
