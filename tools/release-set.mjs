#!/usr/bin/env node
// The release set: the aggregate rhizomatic and its tier packages, one version (PK-5).
// This module reads the set, checks that it agrees with itself and with a tag, derives the
// publish order, sets a new version on all of it at once, and runs the release command.
//   node tools/release-set.mjs check [--tag rhizomatic-vX.Y.Z]
// implementations/ts/tools/release.ts runs releaseCommand. tools/publish-set.mjs publishes.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FORMER_SCOPE, packageDirectories, tsWorkspaces } from "./package-boundary-scan.mjs";

export const TAG_PREFIX = "rhizomatic-v";
const DEP_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;

// The six packages and their directories under implementations/ts. The list comes from the one
// record of package directories (SPEC-19 C-2), not from the `workspaces` field.
export const RELEASE_PACKAGES = Object.entries(packageDirectories).map(([key, dir]) => ({
  name: key === "aggregate" ? "rhizomatic" : `rhizomatic-${key}`,
  dir,
}));
// SPEC-19 §10.4: each member's name before 2026-12-02, in the scope @bombadil/. A manifest that
// names one is refused, and a lock entry under one counts as another copy of the member.
export const FORMER_NAMES = new Map(RELEASE_PACKAGES.map((p) => [`${FORMER_SCOPE}${p.name}`, p.name]));

export function parseVersion(text) {
  const m = SEMVER.exec(String(text));
  if (!m) return null;
  return { core: [BigInt(m[1]), BigInt(m[2]), BigInt(m[3])], pre: m[4] === undefined ? [] : m[4].split(".") };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function compareVersions(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) throw new Error(`Cannot compare ${a} and ${b}: one is not a valid version.`);
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return cmp(x.core[i], y.core[i]);
  if (x.pre.length === 0 || y.pre.length === 0) return Math.sign(y.pre.length - x.pre.length);
  for (let i = 0; i < Math.min(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === q) continue;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn) return cmp(BigInt(p), BigInt(q));
    if (pn !== qn) return pn ? -1 : 1;
    return cmp(p, q);
  }
  return Math.sign(x.pre.length - y.pre.length);
}

export function isPrerelease(version) {
  return (parseVersion(version)?.pre.length ?? 0) > 0;
}

export function distTagFor(version) {
  return isPrerelease(version) ? "next" : "latest";
}

// Reads `--name value`, `--name=value` and boolean `--name`. Any other dash argument, a repeated
// flag, a value flag with no value and a boolean flag with a value are errors. Other arguments
// are positionals.
export function parseFlags(argv, { values = [], booleans = [] }) {
  const flags = {};
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("-")) {
      positionals.push(a);
      continue;
    }
    if (!a.startsWith("--")) return { error: `The argument "${a}" is not known.` };
    const eq = a.indexOf("=");
    const name = eq < 0 ? a.slice(2) : a.slice(2, eq);
    if (!values.includes(name) && !(booleans.includes(name) && eq < 0))
      return { error: `The argument "${a}" is not known.` };
    if (name in flags) return { error: `The argument --${name} is given twice. Give it once.` };
    if (values.includes(name)) {
      const value = eq < 0 ? argv[++i] : a.slice(eq + 1);
      if (value === undefined || value === "" || (eq < 0 && value.startsWith("-")))
        return { error: `The argument --${name} needs a value, for example --${name} <value>.` };
      flags[name] = value;
    } else flags[name] = true;
  }
  return { flags, positionals };
}

export const withLongHelp = (argv) => argv.map((a) => (a === "-h" ? "--help" : a));

// Quotes a path for a POSIX shell, so that a space or a quote in it stays inside one word.
export const shellQuote = (text) => `'${String(text).replaceAll("'", `'\\''`)}'`;

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const RECORD = "tools/package-boundary-scan.mjs";

// The members are RELEASE_PACKAGES. The `workspaces` field of the aggregate must equal
// tsWorkspaces, and `packages/` must hold exactly the five tier directories. `problems` lists
// each difference, and each manifest that is missing or misnamed.
export function readReleaseSet(tsDir) {
  const problems = [];
  const members = [];
  for (const p of RELEASE_PACKAGES) {
    const file = join(tsDir, p.dir, "package.json");
    if (!existsSync(file)) {
      problems.push(`${p.name} has no package.json at ${p.dir}.`);
      continue;
    }
    const manifest = readJson(file);
    if (manifest.name !== p.name) problems.push(`${p.dir}/package.json names ${manifest.name}, not ${p.name}.`);
    members.push({ dir: p.dir, path: join(tsDir, p.dir), manifest, root: p.dir === "." });
  }
  const root = members.find((m) => m.root);
  if (root && JSON.stringify(root.manifest.workspaces) !== JSON.stringify(tsWorkspaces))
    problems.push(
      `package.json has workspaces ${JSON.stringify(root.manifest.workspaces)}. It must be exactly ${JSON.stringify(tsWorkspaces)} (tsWorkspaces in ${RECORD}).`,
    );
  const tiers = RELEASE_PACKAGES.filter((p) => p.dir !== ".").map((p) => p.dir);
  const found = existsSync(join(tsDir, "packages"))
    ? readdirSync(join(tsDir, "packages"), { withFileTypes: true }).map((e) => `packages/${e.name}`)
    : [];
  for (const dir of tiers) if (!found.includes(dir)) problems.push(`The tier directory ${dir} is missing.`);
  for (const dir of found)
    if (!tiers.includes(dir))
      problems.push(`${dir} is not a tier directory of the release set (packageDirectories in ${RECORD}). Remove it.`);
  return { tsDir, members, problems, names: new Set(RELEASE_PACKAGES.map((p) => p.name)) };
}

// The package names that the `resolved` value of a lock entry can name: each segment of the
// path, without a `.tgz`, `.tar.gz`, `.tar` or `.git` suffix, and also without a `-<version>`
// suffix. A registry tarball of a member names it under any scope, so the rule refuses such a copy.
function resolvedNames(resolved) {
  const names = new Set();
  for (const part of String(resolved ?? "").split(/[/#?:]/)) {
    const bare = part.replace(/\.(tgz|tar\.gz|tar|git)$/, "");
    names.add(bare);
    const m = /^(.+?)-(\d+\.\d+\.\d+.*)$/.exec(bare);
    if (m && parseVersion(m[2])) names.add(m[1]);
  }
  return names;
}

function pinsOf(manifest, names) {
  const pins = [];
  for (const field of DEP_FIELDS)
    for (const [name, spec] of Object.entries(manifest[field] ?? {}))
      if (names.has(name)) pins.push({ field, name, spec });
  return pins;
}

// Every package after the packages it depends on, the aggregate last.
export function publishOrder(set) {
  if (set.problems.length) throw new Error(["The release set is not complete:", ...set.problems].join("\n"));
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
    ready.sort((a, b) => cmp(a.manifest.name, b.manifest.name));
    order.push(ready[0]);
    done.add(ready[0].manifest.name);
  }
  return [...order, root];
}

// The lock entry of a workspace package must hold the same dependency maps as its manifest:
// the same keys with the same values, and no other key. An absent map equals an empty map.
const LOCK_MAPS = [...DEP_FIELDS, "peerDependenciesMeta"];
const isMap = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
// A map with its keys in sorted order, so that key order never makes a difference. The manifest
// rule gives every value of these maps one flat form, so only the keys of the map need a sort.
const mapKey = (map) =>
  JSON.stringify(Object.fromEntries(Object.entries(map ?? {}).sort(([a], [b]) => cmp(a, b))));
// Outside the six workspace entries and the five tier links, every lock entry comes from here.
export const REGISTRY = "https://registry.npmjs.org/";

// The manifest rule is an allow-list. Each manifest may hold only the top-level keys of its list.
// The lists are the keys that the six manifests held when stage E2 landed.
const COMMON_KEYS = [
  "name",
  "version",
  "type",
  "description",
  "license",
  "author",
  "homepage",
  "repository",
  "bugs",
  "main",
  "types",
  "exports",
  "files",
  "publishConfig",
  "dependencies",
  "peerDependencies",
  "peerDependenciesMeta",
  "devDependencies",
];
export const TIER_KEYS = [...COMMON_KEYS, "typesVersions"];
export const AGGREGATE_KEYS = [...COMMON_KEYS, "keywords", "scripts", "workspaces"];
export const PUBLISH_CONFIG = { access: "public" };
// Script names that npm runs by itself: lifecycle events, and every pre or post hook. Only the
// aggregate has scripts, and only these three of them are such names. The check does not judge
// what a script does.
export const HOOK_SCRIPTS = ["prepare", "preversion", "version"];
const LIFECYCLE = new Set([
  "install",
  "uninstall",
  "prepare",
  "pack",
  "publish",
  "prepublishOnly",
  "version",
  "dependencies",
  "shrinkwrap",
]);
// The pinned pattern of every dependency key: lowercase letters, digits, `-`, `.`, `_` and `~`,
// with an optional `@scope/`, and no `.` or `_` first. It is stricter than what can fold to a
// member name, so a key that equals no member name cannot fold to one. It is not npm's full
// name rule: npm also refuses some names that the pattern accepts, such as `node_modules`.
const PACKAGE_NAME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;
const foldName = (key) => key.toLowerCase();
// The registry ranges that the six manifests use: `*` and `^MAJOR.MINOR.PATCH`.
const RANGE = /^(\*|\^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*))$/;

// PK-5, as an allow-list. Every dependency key matches the pinned pattern, and no two keys differ
// only in case. A package of the set names another member only in
// `dependencies`, under the member's own name, with exactly the set version. Every other
// dependency is `*` or `^MAJOR.MINOR.PATCH`. Each key of peerDependenciesMeta is a peer dependency,
// and each value is {"optional": true} or {"optional": false}.
function manifestProblems(m, names, version) {
  const problems = [];
  const name = m.manifest.name;
  const keys = m.root ? AGGREGATE_KEYS : TIER_KEYS;
  for (const key of Object.keys(m.manifest))
    if (!keys.includes(key))
      problems.push(`${name} has the key "${key}". The release set permits only: ${keys.join(", ")}.`);
  if (JSON.stringify(m.manifest.publishConfig) !== JSON.stringify(PUBLISH_CONFIG))
    problems.push(
      `${name} has publishConfig ${JSON.stringify(m.manifest.publishConfig)}. It must be exactly ${JSON.stringify(PUBLISH_CONFIG)}.`,
    );
  for (const script of Object.keys(m.manifest.scripts ?? {}))
    if ((LIFECYCLE.has(script) || /^(pre|post)/.test(script)) && !HOOK_SCRIPTS.includes(script))
      problems.push(`${name} has the script "${script}", which npm runs by itself. The release set permits only: ${HOOK_SCRIPTS.join(", ")}.`);
  const written = new Map();
  for (const field of [...DEP_FIELDS, "peerDependenciesMeta"])
    for (const dep of Object.keys(m.manifest[field] ?? {})) {
      if (FORMER_NAMES.has(dep))
        problems.push(`${name} names ${dep} in ${field}. That is the former name of ${FORMER_NAMES.get(dep)}. Name the member.`);
      if (!PACKAGE_NAME.test(dep))
        problems.push(`${name} names ${JSON.stringify(dep)} in ${field}. A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.`);
      const other = written.get(foldName(dep));
      if (other !== undefined && other !== dep)
        problems.push(`${name} names both ${JSON.stringify(other)} and ${JSON.stringify(dep)}. They differ only in case.`);
      written.set(foldName(dep), dep);
    }
  for (const field of DEP_FIELDS)
    for (const [dep, spec] of Object.entries(m.manifest[field] ?? {})) {
      if (names.has(dep)) {
        if (field !== "dependencies")
          problems.push(`${name} names ${dep} in ${field}. A member may name another only in dependencies.`);
        else if (spec !== version)
          problems.push(`${name} pins ${dep} at ${spec} in ${field}. The pin must be exactly ${version}.`);
      } else if (typeof spec !== "string" || !RANGE.test(spec))
        problems.push(`${name} gives ${dep} the spec ${JSON.stringify(spec)} in ${field}. Only * or ^MAJOR.MINOR.PATCH is permitted.`);
    }
  for (const [dep, meta] of Object.entries(m.manifest.peerDependenciesMeta ?? {})) {
    if (!Object.hasOwn(m.manifest.peerDependencies ?? {}, dep))
      problems.push(`${name} names ${dep} in peerDependenciesMeta, but not in peerDependencies.`);
    const flat = isMap(meta) && Object.keys(meta).length === 1 && typeof meta.optional === "boolean";
    if (!flat)
      problems.push(
        `${name} gives ${dep} the value ${JSON.stringify(meta)} in peerDependenciesMeta. Only {"optional":true} or {"optional":false} is permitted.`,
      );
  }
  return problems;
}

// The answer to one question: does the whole set say one version, and does the tag say it too?
// It returns the problems it finds. An empty list means that the set agrees.
export function checkReleaseSet(tsDir, { tag } = {}) {
  const set = readReleaseSet(tsDir);
  const problems = [...set.problems];
  const root = set.members.find((m) => m.root);
  const version = root?.manifest.version;
  if (!parseVersion(version)) problems.push(`The version ${version} of package.json is not a valid semver version.`);
  for (const m of set.members) {
    if (m.manifest.version !== version)
      problems.push(`${m.manifest.name} (${m.dir}/package.json) has version ${m.manifest.version}, not ${version}.`);
    problems.push(...manifestProblems(m, set.names, version));
  }
  const lockFile = join(tsDir, "package-lock.json");
  if (!existsSync(lockFile)) problems.push("package-lock.json is missing.");
  else {
    const lock = readJson(lockFile);
    const packages = lock.packages ?? {};
    if (lock.version !== version) problems.push(`package-lock.json has version ${lock.version}, not ${version}.`);
    if (root && JSON.stringify(packages[""]?.workspaces) !== JSON.stringify(root.manifest.workspaces))
      problems.push(
        `package-lock.json records workspaces ${JSON.stringify(packages[""]?.workspaces)}, but package.json has ${JSON.stringify(root.manifest.workspaces)}.`,
      );
    const allowed = new Set();
    for (const m of set.members) {
      const key = m.root ? "" : m.dir;
      const entry = packages[key];
      const name = m.manifest.name;
      allowed.add(key);
      if (!entry) {
        problems.push(`package-lock.json has no entry for ${name} at "${key}".`);
        continue;
      }
      if (entry.name !== name) problems.push(`package-lock.json names the entry at "${key}" ${entry.name}, not ${name}.`);
      if (entry.version !== version)
        problems.push(`package-lock.json records ${name} at version ${entry.version}, not ${version}.`);
      for (const field of LOCK_MAPS) {
        const bad = [
          ["package-lock.json records", entry[field]],
          ["package.json has", m.manifest[field]],
        ].filter(([, v]) => v !== undefined && !isMap(v));
        for (const [where, v] of bad)
          problems.push(`${where} the ${field} of ${name} as ${JSON.stringify(v)}, which is not a map.`);
        if (bad.length > 0) continue;
        const want = mapKey(m.manifest[field]);
        const got = mapKey(entry[field]);
        if (want !== got)
          problems.push(`package-lock.json records the ${field} of ${name} as ${got}, but package.json has ${want}.`);
      }
      if (!m.root) {
        const link = packages[`node_modules/${name}`];
        allowed.add(`node_modules/${name}`);
        if (!link?.link || posix.normalize(String(link.resolved)) !== m.dir)
          problems.push(`package-lock.json does not link ${name} to the workspace directory ${m.dir}.`);
      }
    }
    const memberDirs = new Set(set.members.map((m) => m.dir));
    for (const [key, entry] of Object.entries(packages)) {
      if (allowed.has(key)) continue;
      const resolved = resolvedNames(entry.resolved);
      const named = [...set.names].find(
        (n) =>
          resolved.has(n) ||
          [n, `${FORMER_SCOPE}${n}`].some(
            (spelling) =>
              key === `node_modules/${spelling}` ||
              key.endsWith(`/node_modules/${spelling}`) ||
              entry.name === spelling,
          ),
      );
      if (named || (entry.link && memberDirs.has(posix.normalize(String(entry.resolved)))))
        problems.push(`package-lock.json holds another copy of ${named ?? entry.resolved} at ${key}, version ${entry.version}.`);
      else if (entry.link || typeof entry.resolved !== "string" || !entry.resolved.startsWith(REGISTRY))
        problems.push(
          `package-lock.json resolves ${key} from ${JSON.stringify(entry.resolved)}${entry.link ? " as a link" : ""}. Only the six workspace entries and the five tier links may come from outside ${REGISTRY}.`,
        );
    }
  }
  if (tag !== undefined && tag !== `${TAG_PREFIX}${version}`)
    problems.push(`The tag ${tag} does not match the version. The tag for ${version} is ${TAG_PREFIX}${version}.`);
  return { version, problems };
}

export function setFiles(set) {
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
    after(files);
  } catch (err) {
    for (const [f, bytes] of saved) writeFileSync(f, bytes);
    throw err;
  }
  return files;
}

export const HELP = `Usage: npm run release -- --version <version> [--dry-run] [--no-git] [--skip-gates] [--stable]

Sets one version on rhizomatic and its tier packages, and cuts the release tag.
CI publishes the packages when the tag arrives (.github/workflows/release.yml).

  --version <v>   The exact new version, for example 0.12.0-next.0. It must be greater than the current version.
  --dry-run       Print the plan. Change nothing and run nothing.
  --no-git        Change the files only. Do not check the tree, commit, tag or push.
  --skip-gates    Do not run npm run check before the change and npm run build after it.
  --stable        Permit a version with no prerelease identifier. A stable release needs the owner's word.

The command changes every package.json of the set, each pin of one package on another, and package-lock.json.
If a step fails before the commit succeeds, the command restores every file. It also unstages them
when git can write its index.
The command does not run when GIT_DIR or GIT_WORK_TREE is set, unless you give --no-git.`;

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
  const env = deps.env ?? process.env;
  const parsed = parseFlags(withLongHelp(argv), {
    values: ["version"],
    booleans: ["dry-run", "no-git", "skip-gates", "stable", "help"],
  });
  if (parsed.error) {
    error(`${parsed.error}\n\n${HELP}`);
    return 1;
  }
  const { flags, positionals } = parsed;
  if (flags.help) {
    log(HELP);
    return 0;
  }
  const bump = positionals.find((p) => p === "patch" || p === "minor" || p === "major");
  if (bump) {
    error(refuseBump(bump));
    return 1;
  }
  if (positionals.length) {
    error(`The argument "${positionals[0]}" is not known.\n\n${HELP}`);
    return 1;
  }
  const opts = { git: !flags["no-git"], gates: !flags["skip-gates"], dryRun: !!flags["dry-run"] };
  const gitEnv = ["GIT_DIR", "GIT_WORK_TREE"].filter((k) => env[k] !== undefined);
  if (opts.git && gitEnv.length) {
    error(
      [
        `${gitEnv.join(" and ")} is set, so git could act on another repository.`,
        "The release command commits and tags, so it does not run.",
        `Unset ${gitEnv.join(" and ")} and run it again.`,
      ].join("\n"),
    );
    return 1;
  }
  const version = flags.version;
  if (version === undefined) {
    error(`Give the new version with --version.\n\n${HELP}`);
    return 1;
  }
  const v = parseVersion(version);
  if (!v) {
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
  if (v.pre.length === 0 && !flags.stable) {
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
  const message = `rhizomatic and its tier packages ${version}`;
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
    setVersion(tsDir, version, {
      updateLock: () => run("npm", lockArgs),
      after: (files) => {
        if (opts.gates) run("npm", ["run", "build"]);
        if (!opts.git) return;
        try {
          run("git", ["add", "--", ...files]);
          run("git", ["commit", "-m", message]);
        } catch (err) {
          try {
            run("git", ["reset", "-q", "--", ...files]);
          } catch {
            error(
              [
                "git reset failed, so the git index may still hold the staged release files.",
                "The command restores the files on disk. To unstage them, run:",
                `  git reset -- ${files.map(shellQuote).join(" ")}`,
              ].join("\n"),
            );
          }
          throw err;
        }
      },
    });
    if (!opts.git) {
      log(`\nThe set is now at ${version}. The command made no commit and no tag.`);
      return 0;
    }
    run("git", ["tag", "-a", tag, "-m", message]);
    run("git", ["push", "origin", "HEAD", tag]);
    log(`\nCut ${tag}. CI publishes it: https://github.com/bombadil-labs/rhizomatic/actions`);
    return 0;
  } catch (err) {
    error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

const CHECK_USAGE = "Usage: node tools/release-set.mjs check [--tag rhizomatic-vX.Y.Z]";

// The `check` command line. It returns an exit code.
export function checkMain(argv, deps = {}) {
  const tsDir = deps.tsDir ?? resolve(fileURLToPath(new URL("..", import.meta.url)), "implementations/ts");
  const log = deps.log ?? console.log;
  const error = deps.error ?? console.error;
  const parsed = parseFlags(withLongHelp(argv), { values: ["tag"], booleans: ["help"] });
  if (!parsed.error && parsed.flags.help) {
    log(CHECK_USAGE);
    return 0;
  }
  if (parsed.error || parsed.positionals.length !== 1 || parsed.positionals[0] !== "check") {
    error(`${parsed.error ?? "Give the command check."}\n${CHECK_USAGE}`);
    return 1;
  }
  const tag = parsed.flags.tag;
  const { version, problems } = checkReleaseSet(tsDir, { tag });
  if (problems.length) {
    error(["The release set does not agree:", ...problems].join("\n"));
    return 1;
  }
  log(`The release set agrees at ${version}${tag === undefined ? "" : ` and matches the tag ${tag}`}.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exit(checkMain(process.argv.slice(2)));
