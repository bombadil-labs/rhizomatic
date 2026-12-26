// Per-run temporary directory managed by outer.ts across the isolated namespace lifecycle.

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** The prefix of every run directory. */
export const RUN_PREFIX = "rhizomatic-pds-trial-";

/** A new private run directory (mode 0700) under `parent`. */
export function newRunDir(parent: string = tmpdir()): string {
  return mkdtempSync(join(parent, RUN_PREFIX));
}

/** Removes the run directory and everything in it. True when it is gone. */
export function removeRunDir(dir: string): boolean {
  rmSync(dir, { recursive: true, force: true });
  return !existsSync(dir);
}
