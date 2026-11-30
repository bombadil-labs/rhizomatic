#!/usr/bin/env node
// SPEC-19 C-8: `npm run build` starts from no build output, so a tarball carries only what this
// build emits and never a file of an older layout. It deletes the dist directory of the aggregate
// and of each tier package that the map declares. `--ts <dir>` names another TypeScript directory.
import { lstatSync, rmSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { packageDirectories, tsDirectory } from "./package-boundary-scan.mjs";

const index = process.argv.indexOf("--ts");
const ts =
  index === -1
    ? join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), tsDirectory)
    : resolve(process.argv[index + 1]);
// It deletes only a directory. A file or a link named dist is refused, not deleted.
for (const directory of new Set(Object.values(packageDirectories))) {
  const dist = join(ts, directory, "dist");
  let stat;
  try {
    stat = lstatSync(dist);
  } catch {
    continue;
  }
  if (!stat.isDirectory()) {
    console.error(
      `${relative(ts, dist).split(sep).join("/")} is not a directory; clean-dist deletes only a dist directory`,
    );
    process.exit(1);
  }
  rmSync(dist, { recursive: true, force: true });
}
