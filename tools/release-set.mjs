#!/usr/bin/env node
// The release set: the aggregate @bombadil/rhizomatic and its tier packages, one version (PK-5).
// This module reads the set, checks that it agrees with itself and with a tag, derives the
// publish order, sets a new version on all of it at once, and runs the release command.
//   node tools/release-set.mjs check [--tag rhizomatic-vX.Y.Z]
// implementations/ts/tools/release.ts runs releaseCommand. tools/publish-set.mjs publishes.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const TAG_PREFIX = "rhizomatic-v";
const DEP_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

export function parseVersion(text) {
  const m = SEMVER.exec(String(text));
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] === undefined ? [] : m[4].split(".") };
}

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) throw new Error(`cannot compare ${a} and ${b}`);
  for (const k of ["major", "minor", "patch"]) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (x.pre.length === 0 || y.pre.length === 0) return Math.sign(y.pre.length - x.pre.length);
  for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return +p < +q ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return Math.sign(x.pre.length - y.pre.length);
}

export function isPrerelease(version) {
  return (parseVersion(version)?.pre.length ?? 0) > 0;
}

export function distTagFor(version) {
  return isPrerelease(version) ? "next" : "latest";
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

// The members are the workspace root and every directory that its `workspaces` globs name.
export function readReleaseSet(tsDir) {
  const rootManifest = readJson(join(tsDir, "package.json"));
  const members = [{ dir: ".", path: tsDir, manifest: rootManifest, root: true }];
  for (const pattern of rootManifest.workspaces ?? []) {
    const dirs = pattern.endsWith("/*")
      ? readdirSync(join(tsDir, pattern.slice(0, -2)), { withFileTypes: true })
          .filter((e) => e.isDirectory())
          .map((e) => `${pattern.slice(0, -2)}/${e.name}`)
          .sort()
      : [pattern];
    for (const dir of dirs) {
      const file = join(tsDir, dir, "package.json");
      if (existsSync(file)) members.push({ dir, path: join(tsDir, dir), manifest: readJson(file), root: false });
    }
  }
  return { tsDir, members, names: new Set(members.map((m) => m.manifest.name)) };
}

function pinsOf(manifest, names) {
  const pins = [];
  for (const field of DEP_FIELDS)
    for (const [name, spec] of Object.entries(manifest[field] ?? {}))
      if (names.has(name)) pins.push({ field, name, spec });
  return pins;
}

// Every package after the packages it depends on, the workspace root last.
export function publishOrder(set) {
  const tiers = set.members.filter((m) => !m.root);
  const root = set.members.find((m) => m.root);
  const order = [];
  const done = new Set();
  while (order.length < tiers.length) {
    const ready = tiers.filter(
      (m) => !done.has(m.manifest.name) && pinsOf(m.manifest, set.names).every((p) => done.has(p.name)),
    );
    if (ready.length === 0) {
      const left = tiers.filter((m) => !done.has(m.manifest.name)).map((m) => m.manifest.name);
      throw new Error(`The tier packages depend on each other in a cycle, or on the aggregate: ${left.join(", ")}.`);
    }
    ready.sort((a, b) => (a.manifest.name < b.manifest.name ? -1 : 1));
    order.push(ready[0]);
    done.add(ready[0].manifest.name);
  }
  return [...order, root];
}

// The answer to one question: does the whole set say one version, and does the tag say it too?
// It returns the problems it finds. An empty list means that the set agrees.
export function checkReleaseSet(tsDir, { tag } = {}) {
  const set = readReleaseSet(tsDir);
  const problems = [];
  const version = set.members[0].manifest.version;
  if (!parseVersion(version)) problems.push(`The version ${version} of package.json is not a valid semver version.`);
  for (const m of set.members) {
    const name = m.manifest.name;
    if (m.manifest.version !== version)
      problems.push(`${name} (${m.dir}/package.json) has version ${m.manifest.version}, not ${version}.`);
    for (const p of pinsOf(m.manifest, set.names))
      if (p.spec !== version)
        problems.push(`${name} pins ${p.name} at ${p.spec} in ${p.field}. The pin must be exactly ${version}.`);
  }
  const lockFile = join(tsDir, "package-lock.json");
  if (!existsSync(lockFile)) problems.push("package-lock.json is missing.");
  else {
    const lock = readJson(lockFile);
    if (lock.version !== version) problems.push(`package-lock.json has version ${lock.version}, not ${version}.`);
    for (const m of set.members) {
      const key = m.root ? "" : m.dir;
      const entry = lock.packages?.[key];
      const name = m.manifest.name;
      if (!entry) {
        problems.push(`package-lock.json has no entry for ${name} at "${key}".`);
        continue;
      }
      if (entry.version !== version)
        problems.push(`package-lock.json records ${name} at version ${entry.version}, not ${version}.`);
      for (const p of pinsOf(entry, set.names))
        if (p.spec !== version)
          problems.push(`package-lock.json records the pin of ${name} on ${p.name} as ${p.spec}, not ${version}.`);
      if (!m.root) {
        const link = lock.packages?.[`node_modules/${name}`];
        if (!link?.link || link.resolved !== m.dir)
          problems.push(`package-lock.json does not link ${name} to the workspace directory ${m.dir}.`);
      }
    }
  }
  if (tag !== undefined && tag !== `${TAG_PREFIX}${version}`)
    problems.push(`The tag ${tag} does not match the version. The tag for ${version} is ${TAG_PREFIX}${version}.`);
  return { version, problems };
}

function setFiles(set) {
  return [...set.members.map((m) => join(m.path, "package.json")), join(set.tsDir, "package-lock.json")];
}

function writeJson(file, value) {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

// Sets `version` on every manifest and every pin, lets `updateLock` rewrite the lockfile, checks
// the set, then runs `after`. If any step fails, every file returns to its old bytes.
export function setVersion(tsDir, version, { updateLock, after = () => {} }) {
  const set = readReleaseSet(tsDir);
  const files = setFiles(set);
  const saved = new Map(files.map((f) => [f, readFileSync(f)]));
  try {
    for (const m of set.members) {
      const manifest = { ...m.manifest, version };
      for (const field of DEP_FIELDS)
        if (manifest[field])
          manifest[field] = Object.fromEntries(
            Object.entries(manifest[field]).map(([n, s]) => [n, set.names.has(n) ? version : s]),
          );
      writeJson(join(m.path, "package.json"), manifest);
    }
    updateLock(tsDir);
    const { problems } = checkReleaseSet(tsDir);
    if (problems.length) throw new Error(["The set does not agree after the change:", ...problems].join("\n"));
    after();
  } catch (err) {
    for (const [f, bytes] of saved) writeFileSync(f, bytes);
    throw err;
  }
  return files;
}

export const HELP = `Usage: npm run release -- --version <version> [--dry-run] [--no-git] [--skip-gates] [--stable]

Sets one version on @bombadil/rhizomatic and its tier packages, and cuts the release tag.
CI publishes the packages when the tag arrives (.github/workflows/release.yml).

  --version <v>   The exact new version, for example 0.12.0-next.0. It must be greater than the current version.
  --dry-run       Print the plan. Change nothing and run nothing.
  --no-git        Change the files only. Do not check the tree, commit, tag or push.
  --skip-gates    Do not run npm run check before the change and npm run build after it.
  --stable        Permit a version with no prerelease identifier. A stable release needs the owner's word.

The command changes every package.json of the set, each pin of one package on another, and package-lock.json.
If a step fails before the commit, the command puts every file back as it was.`;

function parseArgs(argv) {
  const opts = { dryRun: false, git: true, gates: true, stable: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--no-git") opts.git = false;
    else if (a === "--skip-gates") opts.gates = false;
    else if (a === "--stable") opts.stable = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--version") opts.version = argv[++i];
    else if (a.startsWith("--version=")) opts.version = a.slice("--version=".length);
    else if (a === "patch" || a === "minor" || a === "major") opts.bump = a;
    else opts.unknown = a;
  }
  return opts;
}

function refuseBump(bump) {
  return [
    `The release command no longer takes "${bump}".`,
    "A bump of a prerelease gives a stable version: patch of 0.11.0-next.12 is 0.11.0.",
    "A stable release needs the owner's word, so the command takes only an exact version.",
    "Give the version: npm run release -- --version 0.12.0-next.0",
  ].join("\n");
}

const defaultRun = (cwd) => (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed with exit code ${r.status}.`);
};
const defaultOut = (cwd) => (cmd, args) =>
  spawnSync(cmd, args, { cwd, encoding: "utf8", shell: process.platform === "win32" }).stdout.trim();

// The release command. It returns an exit code. `run` and `out` start processes; a test replaces
// them, so a test never commits, tags or pushes.
export function releaseCommand(argv, deps = {}) {
  const tsDir = deps.tsDir ?? process.cwd();
  const log = deps.log ?? console.log;
  const error = deps.error ?? console.error;
  const run = deps.run ?? defaultRun(tsDir);
  const out = deps.out ?? defaultOut(tsDir);
  const opts = parseArgs(argv);
  if (opts.help) {
    log(HELP);
    return 0;
  }
  if (opts.bump) {
    error(refuseBump(opts.bump));
    return 1;
  }
  if (opts.unknown !== undefined) {
    error(`The release command does not know the argument "${opts.unknown}".\n\n${HELP}`);
    return 1;
  }
  if (opts.version === undefined) {
    error(`Give the new version with --version.\n\n${HELP}`);
    return 1;
  }
  const version = opts.version;
  const parsed = parseVersion(version);
  if (!parsed) {
    error(
      `${version} is not a valid version. Write MAJOR.MINOR.PATCH, with an optional prerelease such as -next.0.\nBuild metadata (+...) is not permitted.`,
    );
    return 1;
  }
  const before = checkReleaseSet(tsDir);
  if (before.problems.length) {
    error(["The set does not agree now. Repair it before a release:", ...before.problems].join("\n"));
    return 1;
  }
  if (compareVersions(version, before.version) <= 0) {
    error(`${version} is not greater than the current version ${before.version}. Give a greater version.`);
    return 1;
  }
  if (parsed.pre.length === 0 && !opts.stable) {
    error(
      [
        `${version} has no prerelease identifier, so it is a stable release.`,
        "A stable release needs the owner's word.",
        "When the owner agrees, run the command again with --stable.",
      ].join("\n"),
    );
    return 1;
  }
  const set = readReleaseSet(tsDir);
  const tag = `${TAG_PREFIX}${version}`;
  const message = `@bombadil/rhizomatic and its tier packages ${version}`;
  const lockArgs = ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"];
  const plan = [
    `Release ${before.version} -> ${version}, npm dist-tag ${distTagFor(version)}, tag ${tag}.`,
    "Packages, in publish order:",
    ...publishOrder(set).map((m) => `  ${m.manifest.name} (${m.dir})`),
    "Pins that change:",
    ...set.members.flatMap((m) =>
      pinsOf(m.manifest, set.names).map((p) => `  ${m.manifest.name} ${p.field} ${p.name}: ${p.spec} -> ${version}`),
    ),
    "Steps:",
    ...(opts.git ? ["  check that the git tree is clean"] : []),
    ...(opts.gates ? ["  npm run check"] : []),
    "  write the new version to every package.json and every pin",
    `  npm ${lockArgs.join(" ")}`,
    "  check that the set agrees at the new version",
    ...(opts.gates ? ["  npm run build"] : []),
    ...(opts.git
      ? [
          `  git commit -m "${message}" (the package.json files and package-lock.json)`,
          `  git tag -a ${tag} -m "${message}"`,
          `  git push origin HEAD ${tag}`,
        ]
      : []),
  ];
  log(plan.join("\n"));
  if (opts.dryRun) {
    log("\nThis was a dry run. The command changed nothing.");
    return 0;
  }
  try {
    if (opts.git && out("git", ["status", "--porcelain"]) !== "") {
      error("The git tree is not clean. Commit or stash your changes first.");
      return 1;
    }
    if (opts.gates) run("npm", ["run", "check"]);
    const files = setVersion(tsDir, version, {
      updateLock: () => run("npm", lockArgs),
      after: () => opts.gates && run("npm", ["run", "build"]),
    });
    if (!opts.git) {
      log(`\nThe set is now at ${version}. The command made no commit and no tag.`);
      return 0;
    }
    run("git", ["add", ...files]);
    run("git", ["commit", "-m", message]);
    run("git", ["tag", "-a", tag, "-m", message]);
    run("git", ["push", "origin", "HEAD", tag]);
    log(`\nCut ${tag}. CI publishes it: https://github.com/bombadil-labs/rhizomatic/actions`);
    return 0;
  } catch (err) {
    error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

function main(argv) {
  const [command, ...rest] = argv;
  if (command !== "check") {
    console.error("Usage: node tools/release-set.mjs check [--tag rhizomatic-vX.Y.Z]");
    return 1;
  }
  const i = rest.indexOf("--tag");
  const tag = i >= 0 ? rest[i + 1] : undefined;
  const tsDir = resolve(fileURLToPath(new URL("..", import.meta.url)), "implementations/ts");
  const { version, problems } = checkReleaseSet(tsDir, { tag });
  if (problems.length) {
    console.error(["The release set does not agree:", ...problems].join("\n"));
    return 1;
  }
  console.log(`The release set agrees at ${version}${tag === undefined ? "" : ` and matches the tag ${tag}`}.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exit(main(process.argv.slice(2)));
