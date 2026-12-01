// The release set: the check that the six packages agree, the publish order, the version change
// and the release command. Each test works on a copy of the manifests and the lockfile.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkReleaseSet,
  compareVersions,
  parseVersion,
  publishOrder,
  readReleaseSet,
  releaseCommand,
  setVersion,
} from "./release-set.mjs";

const ts = fileURLToPath(new URL("../implementations/ts", import.meta.url));
const NAMES = ["algebra", "store", "store-sqlite", "peer", "command"].map((n) => `@bombadil/rhizomatic-${n}`);

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "rhz-release-set-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(ts, "package.json"), join(dir, "package.json"));
  cpSync(join(ts, "package-lock.json"), join(dir, "package-lock.json"));
  for (const p of readdirSync(join(ts, "packages"))) {
    mkdirSync(join(dir, "packages", p), { recursive: true });
    cpSync(join(ts, "packages", p, "package.json"), join(dir, "packages", p, "package.json"));
  }
  return dir;
}
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const edit = (f, change) => {
  const j = read(f);
  change(j);
  writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
};
const snapshot = (dir) => {
  const files = ["package.json", "package-lock.json", ...readdirSync(join(dir, "packages")).map((p) => `packages/${p}/package.json`)];
  return new Map(files.map((f) => [f, readFileSync(join(dir, f), "utf8")]));
};
// Rewrites the lockfile as `npm install --package-lock-only` does for a version change.
const fakeLock = (version) => (dir) =>
  edit(join(dir, "package-lock.json"), (lock) => {
    lock.version = version;
    for (const [key, entry] of Object.entries(lock.packages))
      if (key === "" || key.startsWith("packages/")) {
        entry.version = version;
        for (const n of Object.keys(entry.dependencies ?? {})) if (n.startsWith("@bombadil/rhizomatic")) entry.dependencies[n] = version;
      }
  });

test("the set is the aggregate and the five tier packages, and the tree agrees at one version", () => {
  const set = readReleaseSet(ts);
  assert.deepEqual(
    set.members.map((m) => m.manifest.name).sort(),
    ["@bombadil/rhizomatic", ...NAMES].sort(),
  );
  const { version, problems } = checkReleaseSet(ts, { tag: `rhizomatic-v${set.members[0].manifest.version}` });
  assert.deepEqual(problems, []);
  assert.ok(parseVersion(version));
});

test("the check refuses one manifest that is behind the others", (t) => {
  const dir = fixture(t);
  assert.deepEqual(checkReleaseSet(dir).problems, []);
  edit(join(dir, "packages/peer/package.json"), (j) => (j.version = "0.11.0-next.11"));
  assert.deepEqual(checkReleaseSet(dir).problems, [
    "@bombadil/rhizomatic-peer (packages/peer/package.json) has version 0.11.0-next.11, not 0.11.0-next.12.",
  ]);
});

test("the check refuses one stale pin of a package on another", (t) => {
  const dir = fixture(t);
  edit(join(dir, "packages/command/package.json"), (j) => (j.dependencies["@bombadil/rhizomatic-peer"] = "^0.11.0-next.12"));
  const { problems } = checkReleaseSet(dir);
  assert.deepEqual(problems, [
    "@bombadil/rhizomatic-command pins @bombadil/rhizomatic-peer at ^0.11.0-next.12 in dependencies. The pin must be exactly 0.11.0-next.12.",
  ]);
});

test("the check refuses a stale lockfile: an old version and an old pin", (t) => {
  const dir = fixture(t);
  edit(join(dir, "package-lock.json"), (lock) => {
    lock.packages["packages/store"].version = "0.11.0-next.11";
    lock.packages["packages/command"].dependencies["@bombadil/rhizomatic-algebra"] = "0.11.0-next.11";
  });
  assert.deepEqual(checkReleaseSet(dir).problems, [
    "package-lock.json records the pin of @bombadil/rhizomatic-command on @bombadil/rhizomatic-algebra as 0.11.0-next.11, not 0.11.0-next.12.",
    "package-lock.json records @bombadil/rhizomatic-store at version 0.11.0-next.11, not 0.11.0-next.12.",
  ]);
});

test("the check refuses a tag that does not match the version", (t) => {
  const dir = fixture(t);
  assert.deepEqual(checkReleaseSet(dir, { tag: "rhizomatic-v0.11.0-next.12" }).problems, []);
  assert.deepEqual(checkReleaseSet(dir, { tag: "rhizomatic-v0.12.0-next.0" }).problems, [
    "The tag rhizomatic-v0.12.0-next.0 does not match the version. The tag for 0.11.0-next.12 is rhizomatic-v0.11.0-next.12.",
  ]);
});

test("the publish order puts each package after the packages it depends on, and the aggregate last", (t) => {
  const order = publishOrder(readReleaseSet(ts)).map((m) => m.manifest.name);
  assert.equal(order.at(-1), "@bombadil/rhizomatic");
  const set = readReleaseSet(ts);
  for (const m of set.members) {
    const deps = Object.keys(m.manifest.dependencies ?? {}).filter((n) => set.names.has(n));
    for (const d of deps) assert.ok(order.indexOf(d) < order.indexOf(m.manifest.name), `${d} before ${m.manifest.name}`);
  }
  const dir = fixture(t);
  assert.ok(order.indexOf("@bombadil/rhizomatic-store") < order.indexOf("@bombadil/rhizomatic-peer"), order.join(" "));
  edit(join(dir, "packages/peer/package.json"), (j) => delete j.dependencies["@bombadil/rhizomatic-store"]);
  edit(join(dir, "packages/store/package.json"), (j) => (j.dependencies["@bombadil/rhizomatic-peer"] = j.version));
  const moved = publishOrder(readReleaseSet(dir)).map((m) => m.manifest.name);
  assert.ok(moved.indexOf("@bombadil/rhizomatic-peer") < moved.indexOf("@bombadil/rhizomatic-store"), moved.join(" "));
  edit(join(dir, "packages/peer/package.json"), (j) => (j.dependencies["@bombadil/rhizomatic-command"] = j.version));
  assert.throws(() => publishOrder(readReleaseSet(dir)), /cycle/);
});

test("versions compare by semver precedence, prereleases included", () => {
  const ordered = ["0.11.0-next.2", "0.11.0-next.12", "0.11.0", "0.12.0-alpha", "0.12.0-next.0", "0.12.0-next.0.1", "0.12.0"];
  for (let i = 0; i + 1 < ordered.length; i++) {
    assert.equal(compareVersions(ordered[i], ordered[i + 1]), -1, `${ordered[i]} < ${ordered[i + 1]}`);
    assert.equal(compareVersions(ordered[i + 1], ordered[i]), 1, `${ordered[i + 1]} > ${ordered[i]}`);
  }
  assert.equal(compareVersions("1.2.3-next.4", "1.2.3-next.4"), 0);
  for (const bad of ["1.2", "01.2.3", "1.2.3-", "1.2.3+build.1", "v1.2.3", "1.2.3-next.01"]) assert.equal(parseVersion(bad), null, bad);
});

test("setVersion changes every manifest, every pin and the lockfile together", (t) => {
  const dir = fixture(t);
  setVersion(dir, "0.12.0-next.0", { updateLock: fakeLock("0.12.0-next.0") });
  assert.deepEqual(checkReleaseSet(dir, { tag: "rhizomatic-v0.12.0-next.0" }).problems, []);
  const set = readReleaseSet(dir);
  for (const m of set.members) {
    assert.equal(m.manifest.version, "0.12.0-next.0");
    for (const [n, spec] of Object.entries(m.manifest.dependencies ?? {}))
      if (set.names.has(n)) assert.equal(spec, "0.12.0-next.0", `${m.manifest.name} -> ${n}`);
  }
  assert.equal(read(join(dir, "packages/algebra/package.json")).dependencies["@noble/hashes"], "^1.5.0");
});

test("setVersion puts every file back when the lockfile step fails, leaves it stale, or a later step fails", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  assert.throws(
    () => setVersion(dir, "0.12.0-next.0", { updateLock: () => { throw new Error("npm install failed"); } }),
    /npm install failed/,
  );
  assert.deepEqual(snapshot(dir), before);
  assert.throws(() => setVersion(dir, "0.12.0-next.0", { updateLock: () => {} }), /does not agree after the change[\s\S]*package-lock\.json has version 0\.11\.0-next\.12/);
  assert.deepEqual(snapshot(dir), before);
  assert.throws(
    () => setVersion(dir, "0.12.0-next.0", { updateLock: fakeLock("0.12.0-next.0"), after: () => { throw new Error("build failed"); } }),
    /build failed/,
  );
  assert.deepEqual(snapshot(dir), before);
});

function command(dir, argv, { porcelain = "" } = {}) {
  const calls = [];
  const lines = [];
  const code = releaseCommand(argv, {
    tsDir: dir,
    log: (s) => lines.push(s),
    error: (s) => lines.push(s),
    run: (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      if (args[0] === "install") fakeLock("0.12.0-next.0")(dir);
    },
    out: (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      return porcelain;
    },
  });
  return { code, calls, text: lines.join("\n") };
}

test("the release command refuses patch, minor and major, and says why", (t) => {
  const dir = fixture(t);
  for (const bump of ["patch", "minor", "major"]) {
    const r = command(dir, [bump]);
    assert.equal(r.code, 1);
    assert.deepEqual(r.calls, []);
    assert.match(r.text, new RegExp(`no longer takes "${bump}"`));
    assert.match(r.text, /patch of 0\.11\.0-next\.12 is 0\.11\.0/);
    assert.match(r.text, /--version 0\.12\.0-next\.0/);
  }
});

test("the release command refuses a version that is invalid, not greater, or stable without --stable", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const cases = [
    [[], /Give the new version with --version/],
    [["--version", "0.12"], /0\.12 is not a valid version/],
    [["--version", "0.11.0-next.12"], /not greater than the current version 0\.11\.0-next\.12/],
    [["--version", "0.11.0-next.9"], /not greater than the current version/],
    [["--version", "0.12.0"], /stable release needs the owner's word[\s\S]*--stable/],
    [["--version", "0.12.0-next.0", "--force"], /does not know the argument "--force"/],
  ];
  for (const [argv, message] of cases) {
    const r = command(dir, argv);
    assert.equal(r.code, 1, argv.join(" "));
    assert.match(r.text, message);
    assert.deepEqual(r.calls, [], argv.join(" "));
  }
  assert.equal(command(dir, ["--version", "0.12.0", "--stable", "--dry-run"]).code, 0);
  assert.deepEqual(snapshot(dir), before);
});

test("a dry run prints the plan, runs nothing and changes nothing", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const r = command(dir, ["--version", "0.12.0-next.0", "--dry-run"]);
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.calls, []);
  assert.deepEqual(snapshot(dir), before);
  assert.match(r.text, /Release 0\.11\.0-next\.12 -> 0\.12\.0-next\.0, npm dist-tag next, tag rhizomatic-v0\.12\.0-next\.0\./);
  assert.match(r.text, /@bombadil\/rhizomatic-command dependencies @bombadil\/rhizomatic-peer: 0\.11\.0-next\.12 -> 0\.12\.0-next\.0/);
  assert.match(r.text, /git push origin HEAD rhizomatic-v0\.12\.0-next\.0/);
  assert.match(r.text, /This was a dry run\. The command changed nothing\./);
});

test("--no-git --skip-gates changes the set through npm and runs no git command", (t) => {
  const dir = fixture(t);
  const r = command(dir, ["--version", "0.12.0-next.0", "--no-git", "--skip-gates"]);
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.calls, ["npm install --package-lock-only --ignore-scripts --no-audit --no-fund"]);
  assert.deepEqual(checkReleaseSet(dir, { tag: "rhizomatic-v0.12.0-next.0" }).problems, []);
});

test("the full command runs the gates, then commits, tags and pushes, in that order", (t) => {
  const dir = fixture(t);
  const r = command(dir, ["--version", "0.12.0-next.0"]);
  assert.equal(r.code, 0, r.text);
  const message = "@bombadil/rhizomatic and its tier packages 0.12.0-next.0";
  assert.deepEqual(
    r.calls.map((c) => (c.startsWith("git add ") ? "git add" : c)),
    [
      "git status --porcelain",
      "npm run check",
      "npm install --package-lock-only --ignore-scripts --no-audit --no-fund",
      "npm run build",
      "git add",
      `git commit -m ${message}`,
      `git tag -a rhizomatic-v0.12.0-next.0 -m ${message}`,
      "git push origin HEAD rhizomatic-v0.12.0-next.0",
    ],
  );
  assert.equal(r.calls.find((c) => c.startsWith("git add ")).split(" ").length, 2 + 7);
});

test("the command refuses a dirty git tree before it changes anything", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const r = command(dir, ["--version", "0.12.0-next.0"], { porcelain: " M README.md" });
  assert.equal(r.code, 1);
  assert.match(r.text, /The git tree is not clean/);
  assert.deepEqual(r.calls, ["git status --porcelain"]);
  assert.deepEqual(snapshot(dir), before);
});
