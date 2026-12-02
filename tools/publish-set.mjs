#!/usr/bin/env node
// Publishes the release set in dependency order, the aggregate last (SPEC-19 stage E).
//   node tools/publish-set.mjs --tag rhizomatic-vX.Y.Z [--stable]
// .github/workflows/release.yml runs it after `npm ci` built every package. It checks the set
// against the tag first. A prerelease goes to the npm dist-tag `next`. A stable version goes to
// `latest`, and only with --stable, because a stable release needs the owner's word.
// A retry is safe. Before each publish it asks the registry for <name>@<version>. When that
// version exists, the registry's version string, dist.shasum and dist.integrity must equal those
// of a local `npm pack` of the same package. Then it skips the package. A difference stops the
// run. After each publish it waits until the registry has that exact release, before the next
// package.
// At the end, every package must resolve at the version under its dist-tag.

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkReleaseSet,
  distTagFor,
  isPrerelease,
  parseFlags,
  publishOrder,
  readReleaseSet,
  withLongHelp,
} from "./release-set.mjs";

export function refuseStable(version) {
  return [
    `${version} has no prerelease identifier, so it is a stable release.`,
    "A stable release needs the owner's word. Nothing is published.",
    "When the owner agrees, dispatch release.yml with the input stable set to true.",
  ].join("\n");
}

// The one comparison for every registry answer. It returns null when the answer is the release
// that the run expects, and a reason otherwise. The version must be the same string: npm can
// answer a request with a nearby version. When `expected` has tarball hashes, both must match.
export function releaseMismatch(remote, expected) {
  if (remote?.version !== expected.version)
    return `npm answers with version ${remote?.version ?? "nothing"}, not ${expected.version}.`;
  if (expected.shasum !== undefined && remote.shasum !== expected.shasum)
    return `npm has shasum ${remote.shasum}. The local pack has shasum ${expected.shasum}.`;
  if (expected.integrity !== undefined && remote.integrity !== expected.integrity)
    return `npm has integrity ${remote.integrity}. The local pack has integrity ${expected.integrity}.`;
  return null;
}

// `registry` has four functions, so a test can give a fake registry:
//   view(name, version) -> { version, shasum, integrity } | null   (null: not published)
//   pack(member) -> { shasum, integrity }                           (the local tarball)
//   publish(member, distTag)
//   resolveTag(name, distTag) -> version | null
export async function publishSet({
  order,
  version,
  registry,
  stable = false,
  log = console.log,
  attempts = 5,
  wait = async () => {},
}) {
  if (!isPrerelease(version) && !stable) throw new Error(refuseStable(version));
  const distTag = distTagFor(version);
  for (const member of order) {
    const name = member.manifest.name;
    const remote = registry.view(name, version);
    if (remote) {
      const why = releaseMismatch(remote, { version, ...registry.pack(member) });
      if (why)
        throw new Error(
          [
            `npm answers for ${name}@${version}, but not with the local release.`,
            why,
            "The run stops. Compare the two tarballs before you publish anything more.",
          ].join("\n"),
        );
      log(`${name}@${version} is already on npm with the same tarball. Skipped.`);
      continue;
    }
    const local = registry.pack(member);
    registry.publish(member, distTag);
    for (let attempt = 1; ; attempt++) {
      const after = registry.view(name, version);
      if (after) {
        const why = releaseMismatch(after, { version, ...local });
        if (why)
          throw new Error(
            [
              `npm reported that it published ${name}@${version}, but the registry holds another release.`,
              why,
              "The run stops before it publishes a package that depends on it.",
            ].join("\n"),
          );
        break;
      }
      if (attempt >= attempts)
        throw new Error(
          [
            `npm reported that it published ${name}@${version}, but the registry does not have it.`,
            "The run stops before it publishes a package that depends on it.",
          ].join("\n"),
        );
      await wait();
    }
    log(`${name}@${version} published under ${distTag}.`);
  }
  for (let attempt = 1; ; attempt++) {
    const wrong = [];
    for (const member of order) {
      const name = member.manifest.name;
      const got = registry.resolveTag(name, distTag);
      if (releaseMismatch({ version: got }, { version }))
        wrong.push(`${name}@${distTag} resolves to ${got ?? "nothing"}, not ${version}.`);
    }
    if (wrong.length === 0) {
      log(`All ${order.length} packages resolve at ${version} under ${distTag}.`);
      return;
    }
    if (attempt >= attempts) throw new Error(["Not every package resolves at the version:", ...wrong].join("\n"));
    await wait();
  }
}

// Reads the output of `npm view <name>@<version> version dist.shasum dist.integrity --json`.
// npm exits 0 with no output when the package exists and the version does not. It exits non-zero
// with the code E404 when the package or the version does not exist. Any other result is an error.
export function readView({ status, stdout, stderr }) {
  const text = stdout.trim();
  if (status === 0 && text === "") return null;
  if (status !== 0) {
    if (/"code":\s*"E404"/.test(stdout + stderr)) return null;
    throw new Error(`npm view failed with exit code ${status}:\n${stderr}`);
  }
  const data = JSON.parse(text);
  if (typeof data.version !== "string" || typeof data["dist.shasum"] !== "string" || typeof data["dist.integrity"] !== "string")
    throw new Error(`npm view gave no version, dist.shasum or dist.integrity:\n${text}`);
  return { version: data.version, shasum: data["dist.shasum"], integrity: data["dist.integrity"] };
}

const npmExec = (args, { cwd, inherit = false } = {}) =>
  spawnSync("npm", args, {
    cwd,
    encoding: "utf8",
    stdio: inherit ? "inherit" : "pipe",
    shell: process.platform === "win32",
    maxBuffer: 64 * 1024 * 1024,
  });

// The registry through the npm command line. `exec(args, { cwd, inherit })` runs npm and returns
// { status, stdout, stderr }. A test gives a fake `exec` and reads the arguments.
export function npmRegistry(exec = npmExec) {
  return {
    view(name, version) {
      return readView(exec(["view", `${name}@${version}`, "version", "dist.shasum", "dist.integrity", "--json"]));
    },
    pack(member) {
      const r = exec(["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: member.path });
      if (r.status !== 0) throw new Error(`npm pack failed in ${member.dir}:\n${r.stderr}`);
      const [entry] = JSON.parse(r.stdout);
      if (entry?.name !== member.manifest.name)
        throw new Error(`npm pack in ${member.dir} packed ${entry?.name}, not ${member.manifest.name}.`);
      return { shasum: entry.shasum, integrity: entry.integrity };
    },
    publish(member, distTag) {
      const args = ["publish", "--provenance", "--tag", distTag];
      const r = exec(args, { cwd: member.path, inherit: true });
      if (r.status !== 0) throw new Error(`npm ${args.join(" ")} failed for ${member.manifest.name}.`);
    },
    resolveTag(name, distTag) {
      const r = exec(["view", `${name}@${distTag}`, "version"]);
      return r.status === 0 && r.stdout.trim() !== "" ? r.stdout.trim() : null;
    },
  };
}

const USAGE = "Usage: node tools/publish-set.mjs --tag rhizomatic-vX.Y.Z [--stable]";

// The command line. It returns an exit code.
export async function publishMain(argv, deps = {}) {
  const tsDir = deps.tsDir ?? resolve(fileURLToPath(new URL("..", import.meta.url)), "implementations/ts");
  const log = deps.log ?? console.log;
  const error = deps.error ?? console.error;
  const parsed = parseFlags(withLongHelp(argv), { values: ["tag"], booleans: ["stable", "help"] });
  if (!parsed.error && parsed.flags.help) {
    log(USAGE);
    return 0;
  }
  const problem =
    parsed.error ??
    (parsed.positionals.length
      ? `The argument "${parsed.positionals[0]}" is not known.`
      : parsed.flags.tag === undefined
        ? "Give the release tag with --tag."
        : undefined);
  if (problem) {
    error(`${problem}\n${USAGE}`);
    return 1;
  }
  const { tag, stable = false } = parsed.flags;
  const { version, problems } = checkReleaseSet(tsDir, { tag });
  if (problems.length) {
    error(["The release set does not agree with the tag. Nothing is published:", ...problems].join("\n"));
    return 1;
  }
  if (!isPrerelease(version) && !stable) {
    error(refuseStable(version));
    return 1;
  }
  const order = publishOrder(readReleaseSet(tsDir));
  log(`Publish order: ${order.map((m) => m.manifest.name).join(", ")}.`);
  try {
    await publishSet({
      order,
      version,
      stable,
      log,
      registry: deps.registry ?? npmRegistry(),
      wait: deps.wait ?? (() => new Promise((r) => setTimeout(r, 15_000))),
    });
    return 0;
  } catch (err) {
    error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exit(await publishMain(process.argv.slice(2)));
