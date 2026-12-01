#!/usr/bin/env node
// Publishes the release set in dependency order, the aggregate last (SPEC-19 stage E).
//   node tools/publish-set.mjs --tag rhizomatic-vX.Y.Z
// .github/workflows/release.yml runs it after `npm ci` built every package. It checks the set
// against the tag first. A prerelease goes to the npm dist-tag `next`; a stable version goes to
// `latest`, as before stage C.
// A retry is safe. Before each publish it asks the registry for <name>@<version>. When that
// version exists, the registry's dist.shasum and dist.integrity must equal those of a local
// `npm pack` of the same package. Then it skips the package. A difference stops the run.
// At the end, every package must resolve at the version under its dist-tag.

import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkReleaseSet, distTagFor, publishOrder, readReleaseSet } from "./release-set.mjs";

// `registry` has four functions, so a test can give a fake registry:
//   view(name, version) -> { shasum, integrity } | null   (null: the version is not published)
//   pack(member) -> { shasum, integrity }                  (the local tarball)
//   publish(member, distTag)
//   resolveTag(name, distTag) -> version | null
export async function publishSet({ order, version, registry, log = console.log, attempts = 5, wait = async () => {} }) {
  const distTag = distTagFor(version);
  for (const member of order) {
    const name = member.manifest.name;
    const remote = registry.view(name, version);
    if (remote) {
      const local = registry.pack(member);
      if (remote.shasum !== local.shasum || remote.integrity !== local.integrity)
        throw new Error(
          [
            `${name}@${version} is on npm, but its tarball differs from the local one.`,
            `npm has shasum ${remote.shasum}. The local pack has shasum ${local.shasum}.`,
            "The run stops. Compare the two tarballs before you publish anything more.",
          ].join("\n"),
        );
      log(`${name}@${version} is already on npm with the same tarball. Skipped.`);
      continue;
    }
    registry.publish(member, distTag);
    log(`${name}@${version} published under ${distTag}.`);
  }
  for (let attempt = 1; ; attempt++) {
    const wrong = [];
    for (const member of order) {
      const name = member.manifest.name;
      const got = registry.resolveTag(name, distTag);
      if (got !== version) wrong.push(`${name}@${distTag} resolves to ${got ?? "nothing"}, not ${version}.`);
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
  if (typeof data["dist.shasum"] !== "string" || typeof data["dist.integrity"] !== "string")
    throw new Error(`npm view gave no dist.shasum or dist.integrity:\n${text}`);
  return { shasum: data["dist.shasum"], integrity: data["dist.integrity"] };
}

const npm = (args, cwd) =>
  spawnSync("npm", args, { cwd, encoding: "utf8", shell: process.platform === "win32", maxBuffer: 64 * 1024 * 1024 });

export const npmRegistry = {
  view(name, version) {
    return readView(npm(["view", `${name}@${version}`, "version", "dist.shasum", "dist.integrity", "--json"]));
  },
  pack(member) {
    const r = npm(["pack", "--dry-run", "--json", "--ignore-scripts"], member.path);
    if (r.status !== 0) throw new Error(`npm pack failed in ${member.dir}:\n${r.stderr}`);
    const [entry] = JSON.parse(r.stdout);
    if (entry?.name !== member.manifest.name)
      throw new Error(`npm pack in ${member.dir} packed ${entry?.name}, not ${member.manifest.name}.`);
    return { shasum: entry.shasum, integrity: entry.integrity };
  },
  publish(member, distTag) {
    const args = ["publish", "--provenance", ...(distTag === "latest" ? [] : ["--tag", distTag])];
    const r = spawnSync("npm", args, { cwd: member.path, stdio: "inherit", shell: process.platform === "win32" });
    if (r.status !== 0) throw new Error(`npm ${args.join(" ")} failed for ${member.manifest.name}.`);
  },
  resolveTag(name, distTag) {
    const r = npm(["view", `${name}@${distTag}`, "version"]);
    return r.status === 0 && r.stdout.trim() !== "" ? r.stdout.trim() : null;
  },
};

async function main(argv) {
  const i = argv.indexOf("--tag");
  const tag = i >= 0 ? argv[i + 1] : undefined;
  if (!tag) {
    console.error("Usage: node tools/publish-set.mjs --tag rhizomatic-vX.Y.Z");
    return 1;
  }
  const tsDir = resolve(fileURLToPath(new URL("..", import.meta.url)), "implementations/ts");
  const { version, problems } = checkReleaseSet(tsDir, { tag });
  if (problems.length) {
    console.error(["The release set does not agree with the tag. Nothing is published:", ...problems].join("\n"));
    return 1;
  }
  const order = publishOrder(readReleaseSet(tsDir));
  console.log(`Publish order: ${order.map((m) => m.manifest.name).join(", ")}.`);
  try {
    await publishSet({
      order,
      version,
      registry: npmRegistry,
      wait: () => new Promise((r) => setTimeout(r, 15_000)),
    });
    return 0;
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exit(await main(process.argv.slice(2)));
