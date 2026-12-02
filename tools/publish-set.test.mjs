// The publish run of release.yml, against a fake registry. No test reaches the network.
import test from "node:test";
import assert from "node:assert/strict";
import { publishOrder, readReleaseSet } from "./release-set.mjs";
import { npmRegistry, publishMain, publishSet, readView } from "./publish-set.mjs";
import { editJson, liveTs, makeFixture } from "./release-set-fixture.mjs";
import { join } from "node:path";

const order = publishOrder(readReleaseSet(liveTs));
const names = order.map((m) => m.manifest.name);
const PRE = "1.4.0-next.0";
const tarball = (name, version) => ({ shasum: `sha-${name}-${version}`, integrity: `int-${name}-${version}` });
const release = (name, version) => ({ version, ...tarball(name, version) });

// A registry that holds `published` (name -> release) and records each call. A lookup answers
// only for the exact `name@version` it holds, or for `name@<dist-tag>` through its dist-tags.
// `answers` sets the answer for one `name@request` by hand, for a test that needs npm to answer
// with another release. Dist-tags are per name and per tag: a publish moves only the tag it names.
function fakeRegistry(version, published = {}, tag = "next") {
  const calls = [];
  const releases = new Map(Object.entries(published).map(([n, r]) => [`${n}@${r.version}`, r]));
  const tags = new Map(Object.entries(published).map(([n, r]) => [`${n}@${tag}`, r.version]));
  const answers = new Map();
  return {
    calls,
    releases,
    tags,
    answers,
    view(name, v) {
      calls.push(`view ${name}@${v}`);
      const key = `${name}@${v}`;
      if (answers.has(key)) return answers.get(key);
      if (releases.has(key)) return releases.get(key);
      const tagged = tags.get(key);
      return tagged === undefined ? null : (releases.get(`${name}@${tagged}`) ?? null);
    },
    pack(member) {
      calls.push(`pack ${member.manifest.name}`);
      return tarball(member.manifest.name, version);
    },
    publish(member, distTag) {
      calls.push(`publish ${member.manifest.name} ${distTag}`);
      releases.set(`${member.manifest.name}@${version}`, release(member.manifest.name, version));
      tags.set(`${member.manifest.name}@${distTag}`, version);
    },
    resolveTag(name, distTag) {
      calls.push(`resolve ${name}@${distTag}`);
      return tags.get(`${name}@${distTag}`) ?? null;
    },
  };
}
const only = (calls, prefix) => calls.filter((c) => c.startsWith(prefix));

test("a prerelease publishes all six under next in dependency order, and the final check asks for next", async () => {
  const reg = fakeRegistry(PRE);
  const log = [];
  await publishSet({ order, version: PRE, registry: reg, log: (s) => log.push(s) });
  assert.deepEqual(only(reg.calls, "publish"), names.map((n) => `publish ${n} next`));
  assert.deepEqual(only(reg.calls, "resolve"), names.map((n) => `resolve ${n}@next`));
  assert.equal(names.at(-1), "@bombadil/rhizomatic");
  assert.equal(names.length, 6);
  assert.equal(log.at(-1), `All 6 packages resolve at ${PRE} under next.`);
});

test("a stable version with the opt-in publishes under latest, and the final check asks for latest", async () => {
  const reg = fakeRegistry("1.4.0", {}, "latest");
  await publishSet({ order, version: "1.4.0", registry: reg, stable: true, log: () => {} });
  assert.deepEqual(only(reg.calls, "publish"), names.map((n) => `publish ${n} latest`));
  assert.deepEqual(only(reg.calls, "resolve"), names.map((n) => `resolve ${n}@latest`));
});

test("a stable version without the opt-in is refused before any registry call", async () => {
  const reg = fakeRegistry("1.4.0");
  await assert.rejects(publishSet({ order, version: "1.4.0", registry: reg, log: () => {} }), /stable release needs the owner's word/);
  assert.deepEqual(reg.calls, []);
});

test("the publish command refuses six coherent stable manifests and a matching tag without --stable", async (t) => {
  const dir = makeFixture(t, "1.4.0");
  const reg = fakeRegistry("1.4.0");
  const lines = [];
  const deps = { tsDir: dir, registry: reg, log: (s) => lines.push(s), error: (s) => lines.push(s) };
  assert.equal(await publishMain(["--tag", "rhizomatic-v1.4.0"], deps), 1);
  assert.match(lines.join("\n"), /stable release needs the owner's word\. Nothing is published\./);
  assert.deepEqual(reg.calls, []);
  assert.equal(await publishMain(["--tag", "rhizomatic-v1.4.0", "--stable"], deps), 0, lines.join("\n"));
  assert.deepEqual(only(reg.calls, "publish"), names.map((n) => `publish ${n} latest`));
});

test("the publish command reads --tag in both forms and refuses an unknown or empty argument", async (t) => {
  const dir = makeFixture(t, PRE);
  const run = async (argv) => {
    const reg = fakeRegistry(PRE);
    const lines = [];
    const code = await publishMain(argv, { tsDir: dir, registry: reg, log: (s) => lines.push(s), error: (s) => lines.push(s) });
    return { code, reg, text: lines.join("\n") };
  };
  assert.equal((await run([`--tag=rhizomatic-v${PRE}`])).code, 0);
  assert.equal((await run(["--tag", `rhizomatic-v${PRE}`])).code, 0);
  for (const argv of [
    ["--tag=rhizomatic-v1.4.0-next.1"],
    ["--tag", `rhizomatic-v${PRE}`, "--dry"],
    [],
    ["--tag"],
    ["--tag="],
    ["publish"],
    [`--tag=rhizomatic-v1.4.0-next.1`, `--tag=rhizomatic-v${PRE}`],
    ["--tag", `rhizomatic-v${PRE}`, "--stable", "--stable"],
  ]) {
    const r = await run(argv);
    assert.equal(r.code, 1, argv.join(" "));
    assert.deepEqual(r.reg.calls, [], argv.join(" "));
  }
  assert.match((await run(["--tag", `rhizomatic-v${PRE}`, "--dry"])).text, /The argument "--dry" is not known\./);
  assert.match((await run([`--tag=rhizomatic-v1.4.0-next.1`, `--tag=rhizomatic-v${PRE}`])).text, /--tag is given twice/);
});

test("the npm adapter always passes an explicit dist-tag to publish and to the final lookup", () => {
  const seen = [];
  const reg = npmRegistry((args, opts) => {
    seen.push(args);
    return { status: 0, stdout: "1.0.0\n", stderr: "", opts };
  });
  const member = order[0];
  reg.publish(member, "next");
  reg.publish(member, "latest");
  assert.equal(reg.resolveTag("@bombadil/rhizomatic", "next"), "1.0.0");
  assert.equal(reg.resolveTag("@bombadil/rhizomatic", "latest"), "1.0.0");
  assert.deepEqual(seen, [
    ["publish", "--provenance", "--tag", "next"],
    ["publish", "--provenance", "--tag", "latest"],
    ["view", "@bombadil/rhizomatic@next", "version"],
    ["view", "@bombadil/rhizomatic@latest", "version"],
  ]);
});

test("a retry verifies each package already published, skips it and publishes the rest", async () => {
  const done = Object.fromEntries(names.slice(0, 2).map((n) => [n, release(n, PRE)]));
  const reg = fakeRegistry(PRE, done);
  const log = [];
  await publishSet({ order, version: PRE, registry: reg, log: (s) => log.push(s) });
  assert.deepEqual(only(reg.calls, "pack"), names.map((n) => `pack ${n}`));
  assert.deepEqual(only(reg.calls, "publish"), names.slice(2).map((n) => `publish ${n} next`));
  assert.match(log[0], /is already on npm with the same tarball\. Skipped\./);
});

test("a retry stops when a published tarball differs from the local one", async () => {
  const other = { [names[1]]: { version: PRE, shasum: "sha-other", integrity: `int-${names[1]}-${PRE}` } };
  const reg = fakeRegistry(PRE, { [names[0]]: release(names[0], PRE), ...other });
  await assert.rejects(
    publishSet({ order, version: PRE, registry: reg, log: () => {} }),
    (err) => err.message.startsWith(`npm answers for ${names[1]}@${PRE}, but not with the local release.\nnpm has shasum sha-other.`),
  );
  assert.deepEqual(only(reg.calls, "publish"), []);
  const sameSha = { [names[0]]: { version: PRE, shasum: tarball(names[0], PRE).shasum, integrity: "int-other" } };
  await assert.rejects(
    publishSet({ order, version: PRE, registry: fakeRegistry(PRE, sameSha), log: () => {} }),
    /not with the local release\.\nnpm has integrity int-other\./,
  );
});

test("the run fails when a package does not resolve at the version under its dist-tag", async () => {
  const reg = fakeRegistry(PRE);
  const publish = reg.publish;
  reg.publish = (member, distTag) => {
    publish(member, distTag);
    if (member.manifest.name === names[2]) reg.tags.set(`${names[2]}@next`, "1.3.0-next.9");
  };
  let waits = 0;
  await assert.rejects(
    publishSet({ order, version: PRE, registry: reg, log: () => {}, attempts: 3, wait: async () => void waits++ }),
    (err) => err.message === `Not every package resolves at the version:\n${names[2]}@next resolves to 1.3.0-next.9, not ${PRE}.`,
  );
  assert.equal(waits, 2);
});

test("the final check waits for the registry to catch up", async () => {
  const reg = fakeRegistry(PRE);
  const resolveTag = reg.resolveTag;
  let lag = 2;
  reg.resolveTag = (name, tag) => (lag > 0 ? null : resolveTag(name, tag));
  await publishSet({ order, version: PRE, registry: reg, log: () => {}, wait: async () => void lag-- });
  assert.equal(lag, 0);
});

test("readView: absent is null, present gives the tarball sums, any other failure throws", () => {
  assert.equal(readView({ status: 0, stdout: "", stderr: "" }), null);
  assert.equal(readView({ status: 1, stdout: '{\n  "error": {\n    "code": "E404"\n  }\n}', stderr: "npm error 404" }), null);
  assert.deepEqual(readView({ status: 0, stdout: '{"version":"1.0.0","dist.shasum":"abc","dist.integrity":"sha512-x"}', stderr: "" }), {
    version: "1.0.0",
    shasum: "abc",
    integrity: "sha512-x",
  });
  assert.throws(() => readView({ status: 1, stdout: '{"error":{"code":"ETIMEDOUT"}}', stderr: "timeout" }), /npm view failed/);
  for (const stdout of [
    '{"version":"1.0.0"}',
    '{"dist.shasum":"abc","dist.integrity":"sha512-x"}',
    '{"version":1,"dist.shasum":"abc","dist.integrity":"sha512-x"}',
  ])
    assert.throws(() => readView({ status: 0, stdout, stderr: "" }), /no version, dist\.shasum or dist\.integrity/, stdout);
});

test("a publish that npm reports as done but the registry lacks stops the run before the next package", async () => {
  const reg = fakeRegistry(PRE);
  const publish = reg.publish;
  const lost = names[1];
  reg.publish = (member, distTag) => {
    if (member.manifest.name === lost) return reg.calls.push(`publish ${lost} ${distTag}`);
    publish(member, distTag);
  };
  let waits = 0;
  await assert.rejects(
    publishSet({ order, version: PRE, registry: reg, log: () => {}, attempts: 3, wait: async () => void waits++ }),
    (err) => err.message.startsWith(`npm reported that it published ${lost}@${PRE}, but the registry does not have it.`),
  );
  assert.deepEqual(only(reg.calls, "publish"), names.slice(0, 2).map((n) => `publish ${n} next`));
  assert.equal(waits, 2);
});

test("a manifest with a tag key never reaches the publisher, so it cannot move a dist-tag", async (t) => {
  const dir = makeFixture(t, PRE);
  editJson(join(dir, "packages/command/package.json"), (j) => (j.tag = "latest"));
  const reg = fakeRegistry(PRE);
  const lines = [];
  const code = await publishMain(["--tag", `rhizomatic-v${PRE}`], {
    tsDir: dir,
    registry: reg,
    log: (s) => lines.push(s),
    error: (s) => lines.push(s),
  });
  assert.equal(code, 1);
  assert.match(lines.join("\n"), /@bombadil\/rhizomatic-command has the key "tag"\./);
  assert.deepEqual(reg.calls, []);
});

test("help does not skip the argument check in the publish command line", async (t) => {
  const dir = makeFixture(t, PRE);
  const run = (argv) => publishMain(argv, { tsDir: dir, registry: fakeRegistry(PRE), log: () => {}, error: () => {} });
  assert.equal(await run(["-h"]), 0);
  assert.equal(await run(["--help"]), 0);
  assert.equal(await run(["-h", "--tag", "a", "--tag", "b"]), 1);
  assert.equal(await run(["-h", "--dry"]), 1);
});

const BIG = "1.4.0-next.9007199254740993";
const NEAR = "1.4.0-next.9007199254740992";

test("after a publish, different hashes on npm stop the run before the next package", async () => {
  const reg = fakeRegistry(PRE);
  const publish = reg.publish;
  reg.publish = (member, distTag) => {
    publish(member, distTag);
    if (member.manifest.name === names[0]) reg.answers.set(`${names[0]}@${PRE}`, { version: PRE, shasum: "sha-other", integrity: "int-other" });
  };
  await assert.rejects(
    publishSet({ order, version: PRE, registry: reg, log: () => {} }),
    (err) => err.message.startsWith(`npm reported that it published ${names[0]}@${PRE}, but the registry holds another release.\nnpm has shasum sha-other.`),
  );
  assert.deepEqual(only(reg.calls, "publish"), [`publish ${names[0]} next`]);
});

test("after a publish, an answer with a nearby version is not a confirmation", async () => {
  const reg = fakeRegistry(BIG);
  const publish = reg.publish;
  reg.publish = (member, distTag) => {
    publish(member, distTag);
    reg.answers.set(`${member.manifest.name}@${BIG}`, release(member.manifest.name, NEAR));
  };
  await assert.rejects(
    publishSet({ order, version: BIG, registry: reg, log: () => {} }),
    (err) => err.message.includes(`npm answers with version ${NEAR}, not ${BIG}.`),
  );
  assert.deepEqual(only(reg.calls, "publish"), [`publish ${names[0]} next`]);
});

test("on a retry, an answer with a nearby version is refused", async () => {
  const reg = fakeRegistry(BIG);
  reg.answers.set(`${names[0]}@${BIG}`, release(names[0], NEAR));
  await assert.rejects(
    publishSet({ order, version: BIG, registry: reg, log: () => {} }),
    (err) => err.message === `npm answers for ${names[0]}@${BIG}, but not with the local release.\nnpm answers with version ${NEAR}, not ${BIG}.\nThe run stops. Compare the two tarballs before you publish anything more.`,
  );
  assert.deepEqual(only(reg.calls, "publish"), []);
});

test("the final check needs the exact version string under the dist-tag", async () => {
  const reg = fakeRegistry(BIG);
  const publish = reg.publish;
  reg.publish = (member, distTag) => {
    publish(member, distTag);
    if (member.manifest.name === names[3]) reg.tags.set(`${names[3]}@next`, NEAR);
  };
  await assert.rejects(
    publishSet({ order, version: BIG, registry: reg, log: () => {}, attempts: 1 }),
    (err) => err.message === `Not every package resolves at the version:\n${names[3]}@next resolves to ${NEAR}, not ${BIG}.`,
  );
});

test("after a publish, an integrity that differs alone stops the run", async () => {
  const reg = fakeRegistry(PRE);
  const publish = reg.publish;
  reg.publish = (member, distTag) => {
    publish(member, distTag);
    reg.answers.set(`${member.manifest.name}@${PRE}`, { ...release(member.manifest.name, PRE), integrity: "int-other" });
  };
  await assert.rejects(
    publishSet({ order, version: PRE, registry: reg, log: () => {} }),
    (err) =>
      err.message ===
      `npm reported that it published ${names[0]}@${PRE}, but the registry holds another release.\nnpm has integrity int-other. The local pack has integrity int-${names[0]}-${PRE}.\nThe run stops before it publishes a package that depends on it.`,
  );
  assert.deepEqual(only(reg.calls, "publish"), [`publish ${names[0]} next`]);
});

test("on a retry, an integrity that differs alone is refused", async () => {
  const reg = fakeRegistry(PRE, { [names[0]]: { ...release(names[0], PRE), integrity: "int-other" } });
  await assert.rejects(
    publishSet({ order, version: PRE, registry: reg, log: () => {} }),
    (err) =>
      err.message ===
      `npm answers for ${names[0]}@${PRE}, but not with the local release.\nnpm has integrity int-other. The local pack has integrity int-${names[0]}-${PRE}.\nThe run stops. Compare the two tarballs before you publish anything more.`,
  );
  assert.deepEqual(only(reg.calls, "publish"), []);
});
