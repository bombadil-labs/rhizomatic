// SPEC-19 C-15: a disposable copy of the TypeScript source for a tool test, built from the map in
// package-boundary-scan.mjs. It copies the scanner, the named tools and contract paths, the
// manifest and configurations of each package directory, and each package source root. It holds
// no build output. Its node_modules links each workspace name to the copy's own package
// directory, and shares only the third-party dependencies of this checkout's install.
import { cpSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  boundaryCards,
  packageConfigurations,
  packageDirectories,
  packageName,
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
  for (const path of [
    "tools/package-boundary-scan.mjs",
    ...tools.map((t) => `tools/${t}`),
    ...contracts,
    ...packageConfigurations(ts).map((file) => relative(root, file)),
    ...new Set(Object.values(packageRoots({ ts })).map((at) => relative(root, at))),
  ])
    copy(path);
  const copied = join(scratch, tsDirectory);
  const modules = join(copied, "node_modules");
  const workspace = new Set(Object.keys(packageDirectories).map(packageName));
  mkdirSync(modules, { recursive: true });
  for (const name of readdirSync(join(ts, "node_modules")))
    if (!workspace.has(name) && (!name.startsWith(".") || name === ".bin"))
      symlinkSync(join(ts, "node_modules", name), join(modules, name), "junction");
  for (const [name, directory] of Object.entries(packageDirectories))
    if (name !== "aggregate")
      symlinkSync(join(copied, directory), join(modules, packageName(name)), "junction");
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
