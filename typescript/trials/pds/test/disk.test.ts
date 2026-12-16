// The disk guard of docs/alg2/2-10-blob-repair.md, "Seven more requests at the default setting",
// in disposable directories only. Each test builds its own run root under a fresh private parent
// in the system temporary directory, with the same layout as a run's disk store, and removes it.
// No test touches the trial's own run directories, the checkout or any other path.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, test } from "node:test";
import { claimRunRoot, DiskRefusal, holdBlob, restoreBlob, type RunRoot } from "../src/disk.ts";
import { checkBlobFixture, checkFixture } from "../src/fixture.ts";
import { newRunDir, removeRunDir } from "../src/rundir.ts";

const bx = checkBlobFixture(checkFixture());
const LARGE = bx.Large.bytes;
const RAW = bx.Large.rawCid;
const DID = `did:plc:${"a".repeat(24)}`;
const OTHER_DID = `did:plc:${"b".repeat(24)}`;

interface Layout {
  readonly parent: string;
  readonly dir: string;
  readonly root: RunRoot;
  readonly blobs: string;
  readonly source: string;
}

/** A disposable run root with a run's disk layout, Large at the first DID, and unrelated files. */
function layout(): Layout {
  const parent = mkdtempSync(join(tmpdir(), "pds-disk-test-"));
  const dir = newRunDir(parent);
  const root = claimRunRoot(dir);
  const blobs = join(dir, "pds", "blobs");
  mkdirSync(join(blobs, DID), { recursive: true });
  const source = join(blobs, DID, RAW);
  writeFileSync(source, LARGE);
  // Unrelated files: another blob of the same account, the same blob in another account, a temp
  // upload, the settings file and the database.
  writeFileSync(join(blobs, DID, bx.Marked.rawCid), bx.Marked.bytes);
  mkdirSync(join(blobs, OTHER_DID), { recursive: true });
  writeFileSync(join(blobs, OTHER_DID, RAW), LARGE);
  mkdirSync(join(blobs, "tempt", DID), { recursive: true });
  writeFileSync(join(blobs, "tempt", DID, "pendingkey"), LARGE);
  writeFileSync(join(dir, "settings.json"), "{}");
  writeFileSync(join(dir, "pds", "account.sqlite"), "db");
  return { parent, dir, root, blobs, source };
}

const cleanup = (l: Layout): void => {
  rmSync(l.parent, { recursive: true, force: true });
};

/** Every entry under the root but the source and any holding directory: path, type, inode, and for a file its links, size, time and digest. */
function snapshot(l: Layout): string[] {
  const out: string[] = [];
  const visit = (path: string): void => {
    for (const name of readdirSync(path).sort()) {
      const full = join(path, name);
      if (full === l.source || (path === l.dir && name.startsWith("held-"))) continue;
      const s = lstatSync(full);
      const kind = s.isSymbolicLink() ? "link" : s.isDirectory() ? "dir" : "file";
      const digest = kind === "file" ? createHash("sha256").update(readFileSync(full)).digest("hex") : "";
      // A directory's own times change when an entry is added or removed: keep its identity only.
      out.push(kind === "dir" ? `${relative(l.dir, full)} dir ${s.ino}` : `${relative(l.dir, full)} ${kind} ${s.ino} ${s.nlink} ${s.size} ${s.mtimeMs} ${digest}`);
      if (kind === "dir") visit(full);
    }
  };
  visit(l.dir);
  return out;
}

const holdings = (l: Layout): string[] => readdirSync(l.dir).filter((name) => name.startsWith("held-"));

/** A refusal before anything moved: the source as it was, no holding directory, nothing else changed. */
function refusedBeforeMoving(l: Layout, run: () => unknown, message: RegExp, sourceDigest: string | null = createHash("sha256").update(LARGE).digest("hex")): void {
  const before = snapshot(l);
  assert.throws(run, (error: unknown) => error instanceof DiskRefusal && message.test(error.message));
  assert.deepEqual(holdings(l), []);
  assert.deepEqual(snapshot(l), before);
  if (sourceDigest !== null) assert.equal(createHash("sha256").update(readFileSync(l.source)).digest("hex"), sourceDigest);
}

describe("the disk guard", () => {
  test("the publisher and the reader import no filesystem module", () => {
    for (const name of ["repair.ts", "xrpc.ts", "reconcile.ts", "http.ts"]) {
      const source = readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
      assert.doesNotMatch(source, /from "(?:node:)?fs(?:\/promises)?"|from "\.\/disk\.ts"|from "\.\/rundir\.ts"/, name);
    }
  });

  test("hold then restore: only the one file moves, inside the run, and comes back unchanged", () => {
    const l = layout();
    try {
      const before = snapshot(l);
      const ino = lstatSync(l.source).ino;
      const held = holdBlob(l.root, DID, RAW, LARGE);
      assert.equal(existsSync(l.source), false);
      assert.equal(held.holding.startsWith(`${l.dir}/held-`), true);
      assert.equal(held.heldFile.startsWith(l.blobs), false, "the hold is outside the blob store");
      assert.equal(lstatSync(held.holding).mode & 0o777, 0o700);
      assert.deepEqual([lstatSync(held.heldFile).ino, lstatSync(held.heldFile).nlink], [ino, 1]);
      assert.deepEqual(snapshot(l), before, "unrelated files untouched");
      restoreBlob(held, LARGE);
      assert.deepEqual([lstatSync(l.source).ino, lstatSync(l.source).nlink], [ino, 1]);
      assert.ok(readFileSync(l.source).equals(LARGE));
      assert.deepEqual(holdings(l), []);
      assert.deepEqual(snapshot(l), before, "unrelated files untouched");
    } finally {
      cleanup(l);
    }
  });

  test("a symlink in place of the file: refused before moving anything", () => {
    const l = layout();
    try {
      const elsewhere = join(l.parent, "elsewhere");
      writeFileSync(elsewhere, LARGE);
      rmSync(l.source);
      symlinkSync(elsewhere, l.source);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /symlink/);
      assert.ok(lstatSync(l.source).isSymbolicLink() && readFileSync(elsewhere).equals(LARGE));
    } finally {
      cleanup(l);
    }
  });

  test("a symlinked account directory: refused before moving anything", () => {
    const l = layout();
    try {
      const elsewhere = join(l.parent, "account");
      renameSync(join(l.blobs, DID), elsewhere);
      symlinkSync(elsewhere, join(l.blobs, DID));
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /not a real directory/);
      assert.ok(readFileSync(join(elsewhere, RAW)).equals(LARGE));
    } finally {
      cleanup(l);
    }
  });

  test("a symlinked blob store: refused before moving anything", () => {
    const l = layout();
    try {
      const elsewhere = join(l.parent, "store");
      renameSync(l.blobs, elsewhere);
      symlinkSync(elsewhere, l.blobs);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /blobs is not a real directory/);
      assert.ok(readFileSync(join(elsewhere, DID, RAW)).equals(LARGE));
    } finally {
      cleanup(l);
    }
  });

  test("changed bytes at the exact length: refused before moving anything", () => {
    const l = layout();
    try {
      const changed = Buffer.from(LARGE);
      changed[200]! ^= 1;
      writeFileSync(l.source, changed);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /bytes differ/, createHash("sha256").update(changed).digest("hex"));
    } finally {
      cleanup(l);
    }
  });

  test("one more octet: refused before moving anything", () => {
    const l = layout();
    try {
      const longer = Buffer.concat([LARGE, Buffer.from("x")]);
      writeFileSync(l.source, longer);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /32770 octets/, createHash("sha256").update(longer).digest("hex"));
    } finally {
      cleanup(l);
    }
  });

  test("a second hard link to the file: refused before moving anything", () => {
    const l = layout();
    try {
      linkSync(l.source, join(l.parent, "second-link"));
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /2 links/);
    } finally {
      cleanup(l);
    }
  });

  test("a missing file: refused, nothing created", () => {
    const l = layout();
    try {
      rmSync(l.source);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /missing/, null);
    } finally {
      cleanup(l);
    }
  });

  for (const did of ["did:plc:../../etc", "../x", `did:plc:${"A".repeat(24)}`, `did:web:${"a".repeat(24)}`, `${DID}/x`, ""]) {
    test(`an unsafe DID ${JSON.stringify(did)}: refused before moving anything`, () => {
      const l = layout();
      try {
        refusedBeforeMoving(l, () => holdBlob(l.root, did, RAW, LARGE), /not a did:plc identifier/);
      } finally {
        cleanup(l);
      }
    });
  }

  test("bytes that do not have the fixed raw CID: refused before moving anything", () => {
    const l = layout();
    try {
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, bx.Marked.rawCid, LARGE), /fixed raw CID/);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, bx.Marked.bytes), /fixed raw CID/);
    } finally {
      cleanup(l);
    }
  });

  test("a replaced or opened-up run root: refused before moving anything", () => {
    const l = layout();
    try {
      chmodSync(l.dir, 0o755);
      refusedBeforeMoving(l, () => holdBlob(l.root, DID, RAW, LARGE), /not private/);
      chmodSync(l.dir, 0o700);
      // The same path, another directory: its inode differs from the claim.
      const moved = join(l.parent, "moved");
      renameSync(l.dir, moved);
      mkdirSync(l.dir, { mode: 0o700 });
      assert.throws(() => holdBlob(l.root, DID, RAW, LARGE), (e: unknown) => e instanceof DiskRefusal && /not the claimed directory/.test(e.message));
      assert.ok(readFileSync(join(moved, "pds", "blobs", DID, RAW)).equals(LARGE));
    } finally {
      cleanup(l);
    }
  });

  test("the claim requires a fresh private run root", () => {
    const parent = mkdtempSync(join(tmpdir(), "pds-disk-test-"));
    try {
      const refused = (dir: string, message: RegExp): void =>
        assert.throws(() => claimRunRoot(dir), (e: unknown) => e instanceof DiskRefusal && message.test(e.message));
      const fresh = newRunDir(parent);
      assert.equal(claimRunRoot(fresh).path, fresh);
      refused("relative/rhizomatic-pds-trial-x", /not absolute/);
      const named = mkdtempSync(join(parent, "other-"));
      refused(named, /not a trial run directory/);
      const used = newRunDir(parent);
      writeFileSync(join(used, "settings.json"), "{}");
      refused(used, /not fresh/);
      const open = newRunDir(parent);
      chmodSync(open, 0o755);
      refused(open, /not private/);
      const target = newRunDir(parent);
      const link = join(parent, "rhizomatic-pds-trial-link");
      symlinkSync(target, link);
      refused(link, /not a real directory/);
      const linkedParent = join(parent, "linked");
      symlinkSync(parent, linkedParent);
      refused(join(linkedParent, relative(parent, fresh)), /symlink/);
      refused(join(parent, "rhizomatic-pds-trial-missing"), /does not exist/);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  test("an occupied restore path: refused, nothing overwritten, the held file kept", () => {
    const l = layout();
    try {
      const held = holdBlob(l.root, DID, RAW, LARGE);
      writeFileSync(l.source, "someone else's file");
      assert.throws(() => restoreBlob(held, LARGE), (e: unknown) => e instanceof DiskRefusal && /reappeared/.test(e.message));
      assert.equal(readFileSync(l.source, "utf8"), "someone else's file");
      assert.ok(readFileSync(held.heldFile).equals(LARGE));
      // A symlink at the original path is also an occupant.
      rmSync(l.source);
      symlinkSync(join(l.parent, "nowhere"), l.source);
      assert.throws(() => restoreBlob(held, LARGE), (e: unknown) => e instanceof DiskRefusal && /reappeared/.test(e.message));
      assert.ok(lstatSync(l.source).isSymbolicLink());
      assert.ok(readFileSync(held.heldFile).equals(LARGE));
    } finally {
      cleanup(l);
    }
  });

  test("a held file that changed: restoration refused, nothing placed", () => {
    const l = layout();
    try {
      const held = holdBlob(l.root, DID, RAW, LARGE);
      const changed = Buffer.from(LARGE);
      changed[0]! ^= 1;
      writeFileSync(held.heldFile, changed);
      assert.throws(() => restoreBlob(held, LARGE), (e: unknown) => e instanceof DiskRefusal && /bytes differ/.test(e.message));
      assert.equal(existsSync(l.source), false);
    } finally {
      cleanup(l);
    }
  });

  test("a failed run after the hold: the outer removal leaves nothing behind", () => {
    const parent = mkdtempSync(join(tmpdir(), "pds-disk-test-"));
    try {
      // A child process claims a run root, holds the file, then fails before any restoration.
      const disk = new URL("../src/disk.ts", import.meta.url).href;
      const fixture = new URL("../src/fixture.ts", import.meta.url).href;
      const rundir = new URL("../src/rundir.ts", import.meta.url).href;
      const script = `
        import { mkdirSync, writeFileSync } from "node:fs";
        import { join } from "node:path";
        import { claimRunRoot, holdBlob } from ${JSON.stringify(disk)};
        import { checkBlobFixture, checkFixture } from ${JSON.stringify(fixture)};
        import { newRunDir } from ${JSON.stringify(rundir)};
        const bx = checkBlobFixture(checkFixture());
        const dir = newRunDir(process.argv[1]);
        const root = claimRunRoot(dir);
        const blobs = join(dir, "pds", "blobs", ${JSON.stringify(DID)});
        mkdirSync(blobs, { recursive: true });
        writeFileSync(join(blobs, bx.Large.rawCid), bx.Large.bytes);
        const held = holdBlob(root, ${JSON.stringify(DID)}, bx.Large.rawCid, bx.Large.bytes);
        process.stdout.write(held.holding + "\\n");
        throw new Error("the run fails after the hold");
      `;
      const run = spawnSync(process.execPath, ["--input-type=module", "-e", script, parent], { encoding: "utf8", timeout: 30_000, env: {} });
      assert.notEqual(run.status, 0);
      const holding = run.stdout.trim();
      assert.ok(holding.startsWith(parent) && existsSync(holding), run.stderr);
      const dirs = readdirSync(parent);
      assert.equal(dirs.length, 1);
      assert.equal(removeRunDir(join(parent, dirs[0]!)), true);
      assert.deepEqual(readdirSync(parent), []);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });
});

