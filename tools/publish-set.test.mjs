// The publish run of release.yml, against a fake registry. No test reaches the network.
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { publishOrder, readReleaseSet } from "./release-set.mjs";
import { publishSet, readView } from "./publish-set.mjs";

const ts = fileURLToPath(new URL("../implementations/ts", import.meta.url));
const order = publishOrder(readReleaseSet(ts));
const names = order.map((m) => m.manifest.name);
const tarball = (name, version) => ({ shasum: `sha-${name}-${version}`, integrity: `int-${name}-${version}` });

// A registry that holds `published` (name -> tarball at `version`) and records each call.
function fakeRegistry(version, published = {}) {
  const calls = [];
  const store = new Map(Object.entries(published));
  const tags = new Map(Object.keys(published).map((n) => [n, version]));
  return {
    calls,
    store,
    tags,
    view(name, v) {
      calls.push(`view ${name}@${v}`);
      return v === version ? (store.get(name) ?? null) : null;
    },
    pack(member) {
      calls.push(`pack ${member.manifest.name}`);
      return tarball(member.manifest.name, version);
    },
    publish(member, distTag) {
      calls.push(`publish ${member.manifest.name} ${distTag}`);
      store.set(member.manifest.name, tarball(member.manifest.name, version));
      tags.set(member.manifest.name, version);
    },
    resolveTag(name) {
      return tags.get(name) ?? null;
    },
  };
}

test("a first run publishes all six under next in dependency order, the aggregate last", async () => {
  const reg = fakeRegistry("0.12.0-next.0");
  const log = [];
  await publishSet({ order, version: "0.12.0-next.0", registry: reg, log: (s) => log.push(s) });
  assert.deepEqual(
    reg.calls.filter((c) => c.startsWith("publish")),
    names.map((n) => `publish ${n} next`),
  );
  assert.equal(names.at(-1), "@bombadil/rhizomatic");
  assert.equal(names.length, 6);
  assert.match(log.at(-1), /^All 6 packages resolve at 0\.12\.0-next\.0 under next\.$/);
});

test("a retry verifies each package already published, skips it and publishes the rest", async () => {
  const done = Object.fromEntries(names.slice(0, 2).map((n) => [n, tarball(n, "0.12.0-next.0")]));
  const reg = fakeRegistry("0.12.0-next.0", done);
  const log = [];
  await publishSet({ order, version: "0.12.0-next.0", registry: reg, log: (s) => log.push(s) });
  assert.deepEqual(
    reg.calls.filter((c) => c.startsWith("pack")),
    names.slice(0, 2).map((n) => `pack ${n}`),
  );
  assert.deepEqual(
    reg.calls.filter((c) => c.startsWith("publish")),
    names.slice(2).map((n) => `publish ${n} next`),
  );
  assert.match(log[0], /is already on npm with the same tarball\. Skipped\./);
});

test("a retry stops when a published tarball differs from the local one", async () => {
  const other = { [names[1]]: { shasum: "sha-other", integrity: `int-${names[1]}-0.12.0-next.0` } };
  const reg = fakeRegistry("0.12.0-next.0", { [names[0]]: tarball(names[0], "0.12.0-next.0"), ...other });
  await assert.rejects(
    publishSet({ order, version: "0.12.0-next.0", registry: reg, log: () => {} }),
    new RegExp(`^Error: ${names[1]}@0\\.12\\.0-next\\.0 is on npm, but its tarball differs from the local one\\.`),
  );
  assert.deepEqual(reg.calls.filter((c) => c.startsWith("publish")), []);
  const sameSha = { [names[0]]: { shasum: tarball(names[0], "0.12.0-next.0").shasum, integrity: "int-other" } };
  await assert.rejects(
    publishSet({ order, version: "0.12.0-next.0", registry: fakeRegistry("0.12.0-next.0", sameSha), log: () => {} }),
    /tarball differs/,
  );
});

test("a stable version publishes without --tag, under latest", async () => {
  const reg = fakeRegistry("0.12.0");
  await publishSet({ order, version: "0.12.0", registry: reg, log: () => {} });
  assert.deepEqual(
    reg.calls.filter((c) => c.startsWith("publish")),
    names.map((n) => `publish ${n} latest`),
  );
});

test("the run fails when a package does not resolve at the version under its dist-tag", async () => {
  const reg = fakeRegistry("0.12.0-next.0");
  const publish = reg.publish;
  reg.publish = (member, distTag) => {
    publish(member, distTag);
    if (member.manifest.name === names[2]) reg.tags.set(member.manifest.name, "0.11.0-next.12");
  };
  let waits = 0;
  await assert.rejects(
    publishSet({ order, version: "0.12.0-next.0", registry: reg, log: () => {}, attempts: 3, wait: async () => void waits++ }),
    new RegExp(`Not every package resolves at the version:\\n${names[2]}@next resolves to 0\\.11\\.0-next\\.12, not 0\\.12\\.0-next\\.0\\.$`),
  );
  assert.equal(waits, 2);
});

test("the final check waits for the registry to catch up", async () => {
  const reg = fakeRegistry("0.12.0-next.0");
  const resolveTag = reg.resolveTag;
  let lag = 2;
  reg.resolveTag = (name) => (lag > 0 ? null : resolveTag(name));
  await publishSet({ order, version: "0.12.0-next.0", registry: reg, log: () => {}, wait: async () => void lag-- });
  assert.equal(lag, 0);
});

test("readView: absent is null, present gives the tarball sums, any other failure throws", () => {
  assert.equal(readView({ status: 0, stdout: "", stderr: "" }), null);
  assert.equal(readView({ status: 1, stdout: '{\n  "error": {\n    "code": "E404"\n  }\n}', stderr: "npm error 404" }), null);
  assert.deepEqual(
    readView({ status: 0, stdout: '{"version":"1.0.0","dist.shasum":"abc","dist.integrity":"sha512-x"}', stderr: "" }),
    { shasum: "abc", integrity: "sha512-x" },
  );
  assert.throws(() => readView({ status: 1, stdout: '{"error":{"code":"ETIMEDOUT"}}', stderr: "timeout" }), /npm view failed/);
  assert.throws(() => readView({ status: 0, stdout: '{"version":"1.0.0"}', stderr: "" }), /no dist\.shasum/);
});
