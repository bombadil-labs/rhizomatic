#!/usr/bin/env node
// SPEC-19 C-8: `npm run build` starts from no build output, so a tarball carries only what this
// build emits and never a file of an older layout. It deletes the dist directory of the aggregate
// and of each tier package that the map declares. `--ts <dir>` names another TypeScript directory.
import { rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { packageDirectories, tsDirectory } from "./package-boundary-scan.mjs";

const index = process.argv.indexOf("--ts");
const ts =
  index === -1
    ? join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), tsDirectory)
    : resolve(process.argv[index + 1]);
for (const directory of new Set(Object.values(packageDirectories)))
  rmSync(join(ts, directory, "dist"), { recursive: true, force: true });
