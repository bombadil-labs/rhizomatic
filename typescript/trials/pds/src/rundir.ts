// The run directory of one setting: created by outer.ts on the host, removed by it after the
// namespace ends, whatever happened inside. Slice 2.10 keeps its held disk file inside this
// directory, so this same removal covers it. The disk tests use these two functions too.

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
