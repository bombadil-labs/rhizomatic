// Slice 2.10 (docs/alg2/2-10-blob-repair.md, "Seven more requests at the default setting"): the
// harness's simulated disk loss and the separate operator restoration. Only inner.ts and the disk
// tests import this module. The publisher and the reader (repair.ts, xrpc.ts) never touch the
// filesystem.
//
// The fault moves aside exactly one file: the first account's permanent Large file of this run's
// own disk store. Its path is derived, never supplied: <run>/pds/blobs/<fresh first DID>/<fixed raw
// CID>. Before moving anything the harness requires:
//
// - the run's private root, claimed when the run started: absolute, no symlink in its path, a
//   real directory of mode 0700 owned by this user, empty at the claim, its device and inode fixed;
// - safe single path components: a did:plc identifier and the raw CID that the expected bytes fix;
// - each directory a real directory (lstat, no symlink) on the root's device, whose real path is
//   its own path;
// - the source a regular file, not a symlink, with one link, the exact length and the exact bytes,
//   read through O_NOFOLLOW from the same inode.
//
// The hold is a new private directory at the root of the run, outside the blob store. The move is
// an exclusive hard link into it, then the removal of the original name. Restoration checks the
// same conditions, refuses when the original path has reappeared, links the held file back
// exclusively (never overwriting) and only then removes the held name and the holding directory.
// Both paths stay inside the run, so the outer cleanup removes them on any failure.

import { closeSync, constants, fstatSync, linkSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, realpathSync, rmdirSync, unlinkSync, type Stats } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { basename, isAbsolute, join } from "node:path";
import { rawCid } from "./fixture.ts";
import { RUN_PREFIX } from "./rundir.ts";
const DID_PLC = /^did:plc:[a-z2-7]{24}$/;
const RAW_CID = /^bafkrei[a-z2-7]{52}$/;

export class DiskRefusal extends Error {
  override readonly name = "DiskRefusal";
}

const refuse = (reason: string): never => {
  throw new DiskRefusal(reason);
};

/** The disk work of the harness, kept apart from the reader's work. */
export interface DiskCost {
  lstat: number;
  realpath: number;
  opened: number;
  octetsRead: number;
  octetsHashed: number;
  octetsCompared: number;
  links: number;
  unlinks: number;
  directories: number;
  ms: number;
}

export const newCost = (): DiskCost => ({ lstat: 0, realpath: 0, opened: 0, octetsRead: 0, octetsHashed: 0, octetsCompared: 0, links: 0, unlinks: 0, directories: 0, ms: 0 });

/** The run's own private root, claimed once when the run starts. */
export interface RunRoot {
  readonly path: string;
  readonly dev: number;
  readonly ino: number;
  readonly uid: number;
}

function lstat(path: string, cost: DiskCost): Stats | null {
  cost.lstat += 1;
  try {
    return lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function real(path: string, cost: DiskCost): string {
  cost.realpath += 1;
  return realpathSync(path);
}

const uid = (): number => process.getuid?.() ?? refuse("no user id on this platform");

/**
 * Claims a fresh private run root: an absolute path with no symlink in it, a real directory of mode
 * 0700 owned by this user, named by outer.ts's prefix, and empty. Throws DiskRefusal otherwise.
 */
export function claimRunRoot(dir: string, cost: DiskCost = newCost()): RunRoot {
  if (!isAbsolute(dir)) refuse("the run root is not absolute");
  if (!basename(dir).startsWith(RUN_PREFIX)) refuse("the run root is not a trial run directory");
  const stats = lstat(dir, cost) ?? refuse("the run root does not exist");
  if (stats.isSymbolicLink() || !stats.isDirectory()) refuse("the run root is not a real directory");
  if (real(dir, cost) !== dir) refuse("the run root's path holds a symlink");
  if ((stats.mode & 0o777) !== 0o700) refuse("the run root is not private (mode 0700)");
  if (stats.uid !== uid()) refuse("the run root belongs to another user");
  cost.directories += 1;
  if (readdirSync(dir).length !== 0) refuse("the run root is not fresh");
  return Object.freeze({ path: dir, dev: stats.dev, ino: stats.ino, uid: stats.uid });
}

function checkRoot(root: RunRoot, cost: DiskCost): void {
  const stats = lstat(root.path, cost) ?? refuse("the run root has gone");
  if (stats.isSymbolicLink() || !stats.isDirectory()) refuse("the run root is not a real directory");
  if (stats.dev !== root.dev || stats.ino !== root.ino || stats.uid !== root.uid) refuse("the run root is not the claimed directory");
  if ((stats.mode & 0o777) !== 0o700) refuse("the run root is not private (mode 0700)");
  if (real(root.path, cost) !== root.path) refuse("the run root's path holds a symlink");
}

/** One safe path component: no separator, no NUL, not . or .., nonempty. */
function component(name: string): string {
  if (name === "" || name === "." || name === ".." || name.includes("/") || name.includes("\0")) refuse(`unsafe path component ${JSON.stringify(name.slice(0, 80))}`);
  return name;
}

/** Each directory from the root down: real, not a symlink, on the root's device, its own real path. */
function walk(root: RunRoot, names: readonly string[], cost: DiskCost): string {
  let path = root.path;
  for (const name of names) {
    path = join(path, component(name));
    const stats = lstat(path, cost) ?? refuse(`missing directory ${name}`);
    if (stats.isSymbolicLink() || !stats.isDirectory()) refuse(`${name} is not a real directory`);
    if (stats.dev !== root.dev) refuse(`${name} is on another device`);
    if (real(path, cost) !== path) refuse(`${name} resolves elsewhere`);
  }
  return path;
}

/** The exact file at `path`: regular, one link, the expected length and bytes, read from the same inode. */
function checkFile(path: string, expected: Uint8Array, root: RunRoot, cost: DiskCost): Stats {
  const stats = lstat(path, cost) ?? refuse("the file is missing");
  if (stats.isSymbolicLink()) refuse("the file is a symlink");
  if (!stats.isFile()) refuse("the file is not a regular file");
  if (stats.nlink !== 1) refuse(`the file has ${stats.nlink} links`);
  if (stats.dev !== root.dev || stats.uid !== root.uid) refuse("the file is not the run's own");
  if (stats.size !== expected.length) refuse(`the file holds ${stats.size} octets, not ${expected.length}`);
  cost.opened += 1;
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const opened = fstatSync(fd);
    if (opened.ino !== stats.ino || opened.dev !== stats.dev) refuse("the file changed while opening");
    // One octet more than expected shows growth.
    const buffer = Buffer.alloc(expected.length + 1);
    let filled = 0;
    for (;;) {
      const n = readSync(fd, buffer, filled, buffer.length - filled, filled);
      if (n === 0) break;
      filled += n;
      if (filled === buffer.length) break;
    }
    cost.octetsRead += filled;
    if (filled !== expected.length) refuse(`read ${filled} octets, not ${expected.length}`);
    cost.octetsCompared += expected.length;
    if (!buffer.subarray(0, filled).equals(expected)) refuse("the file's bytes differ");
  } finally {
    closeSync(fd);
  }
  return stats;
}

/** What the fault moved and where it holds it. */
export interface Held {
  readonly root: RunRoot;
  /** Path parts below the root, for the report: pds, blobs, DID, raw CID. */
  readonly relative: readonly string[];
  readonly source: string;
  readonly holding: string;
  readonly heldFile: string;
  readonly ino: number;
  readonly size: number;
  readonly sha256: string;
}

/**
 * Moves aside exactly the first account's permanent file for `expected`, whose raw CID must be
 * `fixedRaw`, in this run's own disk
 * store, into a new private directory at the root of the run. Throws DiskRefusal before moving
 * anything on any mismatch.
 */
export function holdBlob(root: RunRoot, did: string, fixedRaw: string, expected: Uint8Array, cost: DiskCost = newCost()): Held {
  const started = performance.now();
  try {
    if (!DID_PLC.test(did)) refuse("the DID is not a did:plc identifier");
    cost.octetsHashed += expected.length;
    const raw = rawCid(createHash("sha256").update(expected).digest("hex"));
    if (raw !== fixedRaw) refuse("the expected bytes do not have the fixed raw CID");
    if (!RAW_CID.test(raw)) refuse("the raw CID is not a single safe component");
    checkRoot(root, cost);
    const relative = ["pds", "blobs", did, raw] as const;
    const directory = walk(root, relative.slice(0, 3), cost);
    const source = join(directory, component(raw));
    const stats = checkFile(source, expected, root, cost);

    const holding = join(root.path, `held-${randomBytes(8).toString("hex")}`);
    // Not recursive: refuses an existing entry.
    mkdirSync(holding, { mode: 0o700 });
    cost.directories += 1;
    walk(root, [basename(holding)], cost);
    const heldFile = join(holding, raw);
    // Exclusive: refuses an existing entry. Then only the original name is removed.
    linkSync(source, heldFile);
    cost.links += 1;
    const linked = lstat(heldFile, cost);
    if (linked === null || linked.ino !== stats.ino || linked.nlink !== 2) refuse("the held link is not the checked file");
    unlinkSync(source);
    cost.unlinks += 1;
    if (lstat(source, cost) !== null) refuse("the original path still exists");
    const held = lstat(heldFile, cost);
    if (held === null || held.ino !== stats.ino || held.nlink !== 1) refuse("the held file is not the checked file");
    return Object.freeze({
      root, relative: Object.freeze([...relative]), source, holding, heldFile, ino: stats.ino, size: expected.length,
      sha256: createHash("sha256").update(expected).digest("hex"),
    });
  } finally {
    cost.ms += performance.now() - started;
  }
}

/**
 * The separate operator intervention: puts the held file back at its original path without
 * overwriting anything. Refuses when that path has reappeared. Then removes the held name and the
 * empty holding directory.
 */
export function restoreBlob(held: Held, expected: Uint8Array, cost: DiskCost = newCost()): void {
  const started = performance.now();
  try {
    checkRoot(held.root, cost);
    walk(held.root, held.relative.slice(0, 3), cost);
    walk(held.root, [basename(held.holding)], cost);
    if (lstat(held.source, cost) !== null) refuse("the original path has reappeared");
    const stats = checkFile(held.heldFile, expected, held.root, cost);
    if (stats.ino !== held.ino) refuse("the held file was replaced");
    // Exclusive: EEXIST if anything took the original path meanwhile.
    linkSync(held.heldFile, held.source);
    cost.links += 1;
    const back = lstat(held.source, cost);
    if (back === null || back.ino !== held.ino || back.nlink !== 2) refuse("the restored link is not the held file");
    unlinkSync(held.heldFile);
    cost.unlinks += 1;
    rmdirSync(held.holding);
    cost.directories += 1;
    checkFile(held.source, expected, held.root, cost);
  } finally {
    cost.ms += performance.now() - started;
  }
}
