// The release set: the check that the six packages agree, the publish order, the version change
// and the release command. Each test works on a copy of the manifests and the lockfile, moved to
// the version BASE, so no test depends on the version of the live tree.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  checkMain,
  checkReleaseSet,
  compareVersions,
  parseVersion,
  publishOrder,
  readReleaseSet,
  releaseCommand,
  setVersion,
} from "./release-set.mjs";
import { BASE, editJson as edit, fakeLock, liveTs, makeFixture as fixture, readJson as read, snapshot } from "./release-set-fixture.mjs";

const NEXT = "1.4.0-next.8";
const NAMES = ["algebra", "store", "store-sqlite", "peer", "command"].map((n) => `rhizomatic-${n}`);

test("the set is the aggregate and the five tier packages, and the live tree agrees at one version", () => {
  const set = readReleaseSet(liveTs);
  assert.deepEqual(set.problems, []);
  assert.deepEqual(set.members.map((m) => m.manifest.name).sort(), ["rhizomatic", ...NAMES].sort());
  const live = read(join(liveTs, "package.json")).version;
  const { version, problems } = checkReleaseSet(liveTs, { tag: `rhizomatic-v${live}` });
  assert.deepEqual(problems, []);
  assert.equal(version, live);
});

test("the check refuses one manifest that is behind the others", (t) => {
  const dir = fixture(t);
  assert.deepEqual(checkReleaseSet(dir).problems, []);
  edit(join(dir, "packages/peer/package.json"), (j) => (j.version = "1.4.0-next.6"));
  assert.deepEqual(checkReleaseSet(dir).problems, [
    `rhizomatic-peer (packages/peer/package.json) has version 1.4.0-next.6, not ${BASE}.`,
  ]);
});

test("the check refuses one stale pin of a package on another", (t) => {
  const dir = fixture(t);
  edit(join(dir, "packages/command/package.json"), (j) => (j.dependencies["rhizomatic-peer"] = `^${BASE}`));
  const { problems } = checkReleaseSet(dir);
  assert.equal(
    problems[0],
    `rhizomatic-command pins rhizomatic-peer at ^${BASE} in dependencies. The pin must be exactly ${BASE}.`,
  );
});

test("the check refuses a stale lockfile: an old version and an old pin", (t) => {
  const dir = fixture(t);
  edit(join(dir, "package-lock.json"), (lock) => {
    lock.packages["packages/store"].version = "1.4.0-next.6";
    lock.packages["packages/command"].dependencies["rhizomatic-algebra"] = "1.4.0-next.6";
  });
  const { problems } = checkReleaseSet(dir);
  assert.equal(problems.length, 2, problems.join("\n"));
  assert.equal(problems[0], `package-lock.json records rhizomatic-store at version 1.4.0-next.6, not ${BASE}.`);
  assert.equal(
    problems[1],
    `package-lock.json records the dependencies of rhizomatic-command as {"rhizomatic-algebra":"1.4.0-next.6","rhizomatic-peer":"${BASE}"}, but package.json has {"rhizomatic-algebra":"${BASE}","rhizomatic-peer":"${BASE}"}.`,
  );
});

test("the check refuses a lock entry that lost a pin the manifest still has", (t) => {
  const dir = fixture(t);
  edit(join(dir, "package-lock.json"), (lock) => delete lock.packages["packages/command"].dependencies["rhizomatic-peer"]);
  assert.deepEqual(checkReleaseSet(dir).problems, [
    `package-lock.json records the dependencies of rhizomatic-command as {"rhizomatic-algebra":"${BASE}"}, but package.json has {"rhizomatic-algebra":"${BASE}","rhizomatic-peer":"${BASE}"}.`,
  ]);
});

test("a lock entry of a workspace package holds exactly the dependency maps of its manifest", (t) => {
  const cases = [
    [
      (entry) => (entry.dependencies["@bombadil/rhizomatic-peer"] = "0.11.0-next.12"),
      `package-lock.json records the dependencies of rhizomatic-algebra as {"@bombadil/rhizomatic-peer":"0.11.0-next.12","@noble/curves":"^1.6.0","@noble/hashes":"^1.5.0"}, but package.json has {"@noble/curves":"^1.6.0","@noble/hashes":"^1.5.0"}.`,
    ],
    [
      (entry) => (entry.dependencies["left-pad"] = "^1.3.0"),
      `package-lock.json records the dependencies of rhizomatic-algebra as {"@noble/curves":"^1.6.0","@noble/hashes":"^1.5.0","left-pad":"^1.3.0"}, but package.json has {"@noble/curves":"^1.6.0","@noble/hashes":"^1.5.0"}.`,
    ],
    [
      (entry) => delete entry.dependencies["@noble/hashes"],
      `package-lock.json records the dependencies of rhizomatic-algebra as {"@noble/curves":"^1.6.0"}, but package.json has {"@noble/curves":"^1.6.0","@noble/hashes":"^1.5.0"}.`,
    ],
    [
      (entry) => (entry.devDependencies = { typescript: "^5.7.0" }),
      `package-lock.json records the devDependencies of rhizomatic-algebra as {"typescript":"^5.7.0"}, but package.json has {}.`,
    ],
    [
      (entry) => (entry.peerDependencies = { "left-pad": "*" }),
      `package-lock.json records the peerDependencies of rhizomatic-algebra as {"left-pad":"*"}, but package.json has {}.`,
    ],
    [
      (entry) => (entry.optionalDependencies = { "left-pad": "*" }),
      `package-lock.json records the optionalDependencies of rhizomatic-algebra as {"left-pad":"*"}, but package.json has {}.`,
    ],
    [
      (entry) => (entry.peerDependenciesMeta = { "left-pad": { optional: true } }),
      `package-lock.json records the peerDependenciesMeta of rhizomatic-algebra as {"left-pad":{"optional":true}}, but package.json has {}.`,
    ],
    [
      (entry) => (entry.peerDependenciesMeta = [["left-pad", { optional: true }]]),
      `package-lock.json records the peerDependenciesMeta of rhizomatic-algebra as [["left-pad",{"optional":true}]], which is not a map.`,
    ],
    [
      (entry) => (entry.optionalDependencies = false),
      `package-lock.json records the optionalDependencies of rhizomatic-algebra as false, which is not a map.`,
    ],
    [
      (entry) => (entry.peerDependencies = ["*"]),
      `package-lock.json records the peerDependencies of rhizomatic-algebra as ["*"], which is not a map.`,
    ],
  ];
  for (const [change, message] of cases) {
    const dir = fixture(t);
    edit(join(dir, "package-lock.json"), (lock) => change(lock.packages["packages/algebra"]));
    assert.deepEqual(checkReleaseSet(dir).problems, [message]);
  }
});

test("the map comparison ignores the key order of a map and never takes a list for an object", (t) => {
  const peers = { "left-pad": "*", "right-pad": "*" };
  const meta = { "left-pad": { optional: true }, "right-pad": { optional: false } };
  const has = `package.json has {"left-pad":{"optional":true},"right-pad":{"optional":false}}.`;
  const cases = [
    [{ "right-pad": { optional: false }, "left-pad": { optional: true } }, []],
    [
      { "left-pad": [["optional", true]], "right-pad": { optional: false } },
      [
        `package-lock.json records the peerDependenciesMeta of rhizomatic-algebra as {"left-pad":[["optional",true]],"right-pad":{"optional":false}}, but ${has}`,
      ],
    ],
    [
      { "left-pad": { optional: true, hint: 1 }, "right-pad": { optional: false } },
      [
        `package-lock.json records the peerDependenciesMeta of rhizomatic-algebra as {"left-pad":{"optional":true,"hint":1},"right-pad":{"optional":false}}, but ${has}`,
      ],
    ],
    [
      { "left-pad": { optional: true }, "right-pad": { optional: null } },
      [
        `package-lock.json records the peerDependenciesMeta of rhizomatic-algebra as {"left-pad":{"optional":true},"right-pad":{"optional":null}}, but ${has}`,
      ],
    ],
  ];
  for (const [locked, problems] of cases) {
    const dir = fixture(t);
    edit(join(dir, "packages/algebra/package.json"), (j) => {
      j.peerDependencies = peers;
      j.peerDependenciesMeta = meta;
    });
    edit(join(dir, "package-lock.json"), (lock) => {
      lock.packages["packages/algebra"].peerDependencies = peers;
      lock.packages["packages/algebra"].peerDependenciesMeta = locked;
    });
    assert.deepEqual(checkReleaseSet(dir).problems, problems);
  }
});

test("a value of peerDependenciesMeta in a manifest is exactly one optional flag", (t) => {
  for (const [value, shown] of [
    [{ optional: true, hint: [{ a: 1 }] }, '{"optional":true,"hint":[{"a":1}]}'],
    [{ optional: "yes" }, '{"optional":"yes"}'],
    [[["optional", true]], '[["optional",true]]'],
    [{}, "{}"],
    [{ optional: null }, '{"optional":null}'],
    [{ required: true }, '{"required":true}'],
  ]) {
    const dir = fixture(t);
    edit(join(dir, "packages/algebra/package.json"), (j) => {
      j.peerDependencies = { "left-pad": "*" };
      j.peerDependenciesMeta = { "left-pad": value };
    });
    edit(join(dir, "package-lock.json"), (lock) => {
      lock.packages["packages/algebra"].peerDependencies = { "left-pad": "*" };
      lock.packages["packages/algebra"].peerDependenciesMeta = { "left-pad": value };
    });
    assert.deepEqual(checkReleaseSet(dir).problems, [
      `rhizomatic-algebra gives left-pad the value ${shown} in peerDependenciesMeta. Only {"optional":true} or {"optional":false} is permitted.`,
    ]);
  }
});

test("the check refuses another copy of a set package anywhere in the lockfile", (t) => {
  const dir = fixture(t);
  edit(join(dir, "package-lock.json"), (lock) => {
    lock.packages["packages/command/node_modules/rhizomatic-peer"] = { version: "1.4.0-next.6" };
  });
  assert.deepEqual(checkReleaseSet(dir).problems, [
    "package-lock.json holds another copy of rhizomatic-peer at packages/command/node_modules/rhizomatic-peer, version 1.4.0-next.6.",
  ]);
});

test("the check refuses any workspaces value but the pinned one, and any extra directory in packages", (t) => {
  const dir = fixture(t);
  const pinned = '["packages/*"]';
  for (const workspaces of [
    ["packages/*", "extras/**/*"],
    ["packages/algebra", "packages/store", "packages/store-sqlite", "packages/peer"],
    ["packages/*", "packages/*"],
    [],
  ]) {
    edit(join(dir, "package.json"), (j) => (j.workspaces = workspaces));
    const { problems } = checkReleaseSet(dir, { tag: `rhizomatic-v${BASE}` });
    assert.ok(
      problems.includes(
        `package.json has workspaces ${JSON.stringify(workspaces)}. It must be exactly ${pinned} (tsWorkspaces in tools/package-boundary-scan.mjs).`,
      ),
      problems.join("\n"),
    );
    assert.throws(() => publishOrder(readReleaseSet(dir)), /It must be exactly/);
  }
  const other = fixture(t);
  mkdirSync(join(other, "packages/extra"));
  assert.deepEqual(checkReleaseSet(other).problems, [
    "packages/extra is not a tier directory of the release set (packageDirectories in tools/package-boundary-scan.mjs). Remove it.",
  ]);
});

test("each manifest holds only its allowed keys, and every dependency is a member pin or a plain range", (t) => {
  const cases = [
    [
      (j) => (j.dependencies["old-peer"] = "npm:rhizomatic-peer@0.11.0-next.12"),
      'rhizomatic-command gives old-peer the spec "npm:rhizomatic-peer@0.11.0-next.12" in dependencies. Only * or ^MAJOR.MINOR.PATCH is permitted.',
    ],
    [
      (j) => (j.dependencies["peer-copy"] = "old-peer.tgz"),
      'rhizomatic-command gives peer-copy the spec "old-peer.tgz" in dependencies. Only * or ^MAJOR.MINOR.PATCH is permitted.',
    ],
    [
      (j) => (j.dependencies["left-pad"] = "latest"),
      'rhizomatic-command gives left-pad the spec "latest" in dependencies. Only * or ^MAJOR.MINOR.PATCH is permitted.',
    ],
    [
      (j) => (j.dependencies["peer-copy"] = "file:../peer"),
      'rhizomatic-command gives peer-copy the spec "file:../peer" in dependencies. Only * or ^MAJOR.MINOR.PATCH is permitted.',
    ],
    [
      (j) => (j.devDependencies = { "rhizomatic-store": "1.4.0-next.6" }),
      "rhizomatic-command names rhizomatic-store in devDependencies. A member may name another only in dependencies.",
    ],
    [
      (j) => (j.dependencies["rhizomatic-peer"] = `^${BASE}`),
      `rhizomatic-command pins rhizomatic-peer at ^${BASE} in dependencies. The pin must be exactly ${BASE}.`,
    ],
    [
      (j) => (j.acceptDependencies = { "rhizomatic-peer": "1.4.0-next.6" }),
      /^rhizomatic-command has the key "acceptDependencies"\. The release set permits only: name, version,/,
    ],
    [(j) => (j.tag = "latest"), /^rhizomatic-command has the key "tag"\./],
    [(j) => (j.private = true), /^rhizomatic-command has the key "private"\./],
    [(j) => (j.overrides = { x: "1.0.0" }), /^rhizomatic-command has the key "overrides"\./],
    [(j) => (j.funding = "x"), /^rhizomatic-command has the key "funding"\./],
    [
      (j) => (j.publishConfig = { access: "public", tag: "latest" }),
      'rhizomatic-command has publishConfig {"access":"public","tag":"latest"}. It must be exactly {"access":"public"}.',
    ],
    [
      (j) => (j.dependencies["Rhizomatic-peer"] = "*"),
      'rhizomatic-command names "Rhizomatic-peer" in dependencies. A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.',
    ],
    [
      (j) => (j.dependencies["Rhizomatic-peer"] = "*"),
      'rhizomatic-command names both "rhizomatic-peer" and "Rhizomatic-peer". They differ only in case.',
    ],
    [
      (j) => (j.devDependencies = { "Left-Pad": "^1.3.0" }),
      'rhizomatic-command names "Left-Pad" in devDependencies. A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.',
    ],
    [
      (j) => (j.dependencies["rhizomatic-peer "] = "*"),
      'rhizomatic-command names "rhizomatic-peer " in dependencies. A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.',
    ],
    [
      (j) => (j.dependencies["rhizomatic-p\u0435er"] = "*"),
      'rhizomatic-command names "rhizomatic-p\u0435er" in dependencies. A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.',
    ],
    [
      (j) => (j.peerDependenciesMeta = { "Rhizomatic-peer": { optional: true } }),
      'rhizomatic-command names "Rhizomatic-peer" in peerDependenciesMeta. A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.',
    ],
    [
      (j) => (j.peerDependenciesMeta = { "rhizomatic-peer": { optional: true } }),
      "rhizomatic-command names rhizomatic-peer in peerDependenciesMeta, but not in peerDependencies.",
    ],
  ];
  for (const [change, expected] of cases) {
    const dir = fixture(t);
    edit(join(dir, "packages/command/package.json"), change);
    const { problems } = checkReleaseSet(dir);
    const hit = typeof expected === "string" ? problems.includes(expected) : problems.some((p) => expected.test(p));
    assert.ok(hit, `${expected}\n${problems.join("\n")}`);
  }
  for (const [change, expected] of [
    [(j) => (j.scripts.postpublish = "echo"), 'has the script "postpublish", which npm runs by itself'],
    [(j) => (j.scripts.prepack = "echo"), 'has the script "prepack", which npm runs by itself'],
    [(j) => (j.scripts.prebuild = "echo"), 'has the script "prebuild", which npm runs by itself'],
    [(j) => (j.scripts.install = "echo"), 'has the script "install", which npm runs by itself'],
  ]) {
    const dir = fixture(t);
    edit(join(dir, "package.json"), change);
    const { problems } = checkReleaseSet(dir);
    assert.ok(problems.some((p) => p.startsWith(`rhizomatic ${expected}`)), problems.join("\n"));
  }
  const dir = fixture(t);
  edit(join(dir, "packages/store/package.json"), (j) => (j.scripts = { build: "tsc" }));
  assert.ok(checkReleaseSet(dir).problems.some((p) => p.startsWith('rhizomatic-store has the key "scripts".')));
});

test("a manifest that names a former @bombadil/ name is refused, and a non-member rhizomatic- name is not", (t) => {
  for (const [dep, member] of [
    ["@bombadil/rhizomatic-peer", "rhizomatic-peer"],
    ["@bombadil/rhizomatic", "rhizomatic"],
  ]) {
    const dir = fixture(t);
    for (const [file, at] of [["packages/command/package.json", (j) => j], ["package-lock.json", (j) => j.packages["packages/command"]]])
      edit(join(dir, file), (j) => (at(j).dependencies[dep] = "^0.11.0"));
    assert.deepEqual(checkReleaseSet(dir).problems, [
      `rhizomatic-command names ${dep} in dependencies. That is the former name of ${member}. Name the member.`,
    ]);
  }
  const dir = fixture(t);
  for (const [file, at] of [["packages/command/package.json", (j) => j], ["package-lock.json", (j) => j.packages["packages/command"]]])
    edit(join(dir, file), (j) => (at(j).dependencies["rhizomatic-other"] = "^1.0.0"));
  assert.deepEqual(checkReleaseSet(dir).problems, []);
});

test("a composed and a decomposed spelling of one key are each refused by the key pattern", (t) => {
  const dir = fixture(t);
  const composed = "caf\u00e9";
  const decomposed = "cafe\u0301";
  for (const [file, at] of [["packages/command/package.json", (j) => j], ["package-lock.json", (j) => j.packages["packages/command"]]])
    edit(join(dir, file), (j) => Object.assign(at(j).dependencies, { [composed]: "*", [decomposed]: "*" }));
  const rule = "A dependency key may hold only lowercase letters, digits, -, ., _ and ~, with an optional @scope/.";
  assert.deepEqual(checkReleaseSet(dir).problems, [
    `rhizomatic-command names ${JSON.stringify(composed)} in dependencies. ${rule}`,
    `rhizomatic-command names ${JSON.stringify(decomposed)} in dependencies. ${rule}`,
  ]);
});

test("the check refuses stale workspace metadata and an extra copy of a member in the lockfile", (t) => {
  const cases = [
    [
      (lock) => (lock.packages[""].workspaces = ["packages/algebra"]),
      'package-lock.json records workspaces ["packages/algebra"], but package.json has ["packages/*"].',
    ],
    [
      (lock) => (lock.packages["packages/command"].name = "rhizomatic-peer"),
      'package-lock.json names the entry at "packages/command" rhizomatic-peer, not rhizomatic-command.',
    ],
    [
      (lock) => (lock.packages["node_modules/rhizomatic"] = { version: "1.4.0-next.6" }),
      "package-lock.json holds another copy of rhizomatic at node_modules/rhizomatic, version 1.4.0-next.6.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/old-peer"] = {
          name: "rhizomatic-peer",
          version: "1.4.0-next.6",
          resolved: "https://registry.npmjs.org/rhizomatic-peer/-/rhizomatic-peer-1.4.0-next.6.tgz",
        }),
      "package-lock.json holds another copy of rhizomatic-peer at node_modules/old-peer, version 1.4.0-next.6.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/peer-tarball"] = {
          version: "1.4.0-next.6",
          resolved: "https://registry.npmjs.org/rhizomatic-peer/-/rhizomatic-peer-1.4.0-next.6.tgz",
        }),
      "package-lock.json holds another copy of rhizomatic-peer at node_modules/peer-tarball, version 1.4.0-next.6.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/@bombadil/rhizomatic-peer"] = { version: "0.11.0-next.12" }),
      "package-lock.json holds another copy of rhizomatic-peer at node_modules/@bombadil/rhizomatic-peer, version 0.11.0-next.12.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/x/node_modules/@bombadil/rhizomatic"] = { version: "0.11.0-next.12" }),
      "package-lock.json holds another copy of rhizomatic at node_modules/x/node_modules/@bombadil/rhizomatic, version 0.11.0-next.12.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/old-scope"] = {
          version: "0.11.0-next.12",
          resolved: "https://registry.npmjs.org/@bombadil/rhizomatic-peer/-/rhizomatic-peer-0.11.0-next.12.tgz",
        }),
      "package-lock.json holds another copy of rhizomatic-peer at node_modules/old-scope, version 0.11.0-next.12.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/cached-aggregate"] = {
          version: "0.10.0",
          resolved: "file:vendor/@bombadil/rhizomatic-0.10.0.tar.gz",
        }),
      "package-lock.json holds another copy of rhizomatic at node_modules/cached-aggregate, version 0.10.0.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/left-pad"] = { version: "1.3.0", resolved: "file:vendor/left-pad-1.3.0.tgz" }),
      'package-lock.json resolves node_modules/left-pad from "file:vendor/left-pad-1.3.0.tgz". Only the six workspace entries and the five tier links may come from outside https://registry.npmjs.org/.',
    ],
    [
      (lock) =>
        (lock.packages["node_modules/left-pad"] = {
          version: "1.3.0",
          resolved: "git+ssh://git@github.com/someone/left-pad.git#0123456",
        }),
      'package-lock.json resolves node_modules/left-pad from "git+ssh://git@github.com/someone/left-pad.git#0123456". Only the six workspace entries and the five tier links may come from outside https://registry.npmjs.org/.',
    ],
    [
      (lock) =>
        (lock.packages["node_modules/left-pad"] = {
          version: "1.3.0",
          resolved: "https://registry.example.org/left-pad/-/left-pad-1.3.0.tgz",
        }),
      'package-lock.json resolves node_modules/left-pad from "https://registry.example.org/left-pad/-/left-pad-1.3.0.tgz". Only the six workspace entries and the five tier links may come from outside https://registry.npmjs.org/.',
    ],
    [
      (lock) => (lock.packages["node_modules/left-pad"] = { version: "1.3.0" }),
      "package-lock.json resolves node_modules/left-pad from undefined. Only the six workspace entries and the five tier links may come from outside https://registry.npmjs.org/.",
    ],
    [
      (lock) => (lock.packages["node_modules/vendor-link"] = {
          resolved: "https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz",
          link: true,
        }),
      'package-lock.json resolves node_modules/vendor-link from "https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz" as a link. Only the six workspace entries and the five tier links may come from outside https://registry.npmjs.org/.',
    ],
    [
      (lock) =>
        (lock.packages["node_modules/old-aggregate"] = {
          name: "@bombadil/rhizomatic",
          version: "0.11.0-next.12",
          resolved: "https://example.org/a.tgz",
        }),
      "package-lock.json holds another copy of rhizomatic at node_modules/old-aggregate, version 0.11.0-next.12.",
    ],
    [
      (lock) =>
        (lock.packages["node_modules/repo"] = {
          version: "0.11.0-next.12",
          resolved: "git+ssh://git@github.com/bombadil-labs/rhizomatic.git#0123456",
        }),
      "package-lock.json holds another copy of rhizomatic at node_modules/repo, version 0.11.0-next.12.",
    ],
    [
      (lock) => (lock.packages["node_modules/peer-link"] = { resolved: "packages/peer", link: true }),
      "package-lock.json holds another copy of packages/peer at node_modules/peer-link, version undefined.",
    ],
    [
      (lock) => (lock.packages["node_modules/peer-copy"] = { resolved: "./packages/peer", link: true }),
      "package-lock.json holds another copy of ./packages/peer at node_modules/peer-copy, version undefined.",
    ],
  ];
  for (const [change, message] of cases) {
    const dir = fixture(t);
    edit(join(dir, "package-lock.json"), change);
    assert.deepEqual(checkReleaseSet(dir).problems, [message]);
  }
  for (const [key, resolved] of [
    ["node_modules/rhizomatic-other", "https://registry.npmjs.org/rhizomatic-other/-/rhizomatic-other-1.0.0.tgz"],
    ["node_modules/rhizomatic-tools", "https://registry.npmjs.org/rhizomatic-tools/-/rhizomatic-tools-0.1.0.tgz"],
    ["node_modules/@x/peer", "https://registry.npmjs.org/@x/peer/-/peer-1.0.0.tgz"],
  ]) {
    const dir = fixture(t);
    edit(join(dir, "package-lock.json"), (lock) => (lock.packages[key] = { version: "1.0.0", resolved }));
    assert.deepEqual(checkReleaseSet(dir).problems, [], key);
  }
});

test("the check refuses a tag that does not match the version", (t) => {
  const dir = fixture(t);
  assert.deepEqual(checkReleaseSet(dir, { tag: `rhizomatic-v${BASE}` }).problems, []);
  assert.deepEqual(checkReleaseSet(dir, { tag: `rhizomatic-v${NEXT}` }).problems, [
    `The tag rhizomatic-v${NEXT} does not match the version. The tag for ${BASE} is rhizomatic-v${BASE}.`,
  ]);
});

test("the check command line reads --tag in both forms and refuses an unknown argument", (t) => {
  const dir = fixture(t);
  const run = (argv) => {
    const lines = [];
    const code = checkMain(argv, { tsDir: dir, log: (s) => lines.push(s), error: (s) => lines.push(s) });
    return { code, text: lines.join("\n") };
  };
  assert.equal(run(["check", `--tag=rhizomatic-v${BASE}`]).code, 0);
  assert.equal(run(["check", "--tag", `rhizomatic-v${BASE}`]).code, 0);
  assert.equal(run(["check", `--tag=rhizomatic-v${NEXT}`]).code, 1);
  assert.equal(run(["check", "--tag", `rhizomatic-v${NEXT}`]).code, 1);
  const unknown = run(["check", "--tga", `rhizomatic-v${NEXT}`]);
  assert.equal(unknown.code, 1);
  assert.match(unknown.text, /The argument "--tga" is not known\./);
  assert.match(run(["check", "--tag"]).text, /--tag needs a value/);
  assert.match(run(["check", "--tag="]).text, /--tag needs a value/);
  assert.equal(run([]).code, 1);
  assert.equal(run(["check", "extra"]).code, 1);
  const twice = run(["check", `--tag=rhizomatic-v${NEXT}`, `--tag=rhizomatic-v${BASE}`]);
  assert.equal(twice.code, 1);
  assert.match(twice.text, /The argument --tag is given twice\. Give it once\./);
  assert.equal(run(["check", "--tag", `rhizomatic-v${BASE}`, "--tag", `rhizomatic-v${BASE}`]).code, 1);
});

test("the publish order puts each package after the packages it depends on, and the aggregate last", (t) => {
  const set = readReleaseSet(liveTs);
  const order = publishOrder(set).map((m) => m.manifest.name);
  assert.equal(order.at(-1), "rhizomatic");
  for (const m of set.members)
    for (const d of Object.keys(m.manifest.dependencies ?? {}).filter((n) => set.names.has(n)))
      assert.ok(order.indexOf(d) < order.indexOf(m.manifest.name), `${d} before ${m.manifest.name}`);
  const dir = fixture(t);
  assert.ok(order.indexOf("rhizomatic-store") < order.indexOf("rhizomatic-peer"), order.join(" "));
  edit(join(dir, "packages/peer/package.json"), (j) => delete j.dependencies["rhizomatic-store"]);
  edit(join(dir, "packages/store/package.json"), (j) => (j.dependencies["rhizomatic-peer"] = j.version));
  const moved = publishOrder(readReleaseSet(dir)).map((m) => m.manifest.name);
  assert.ok(moved.indexOf("rhizomatic-peer") < moved.indexOf("rhizomatic-store"), moved.join(" "));
  edit(join(dir, "packages/peer/package.json"), (j) => (j.dependencies["rhizomatic-command"] = j.version));
  assert.throws(() => publishOrder(readReleaseSet(dir)), /cycle/);
});

test("versions compare by semver precedence, prereleases and large numbers included", () => {
  const ordered = [
    "0.11.0-next.2",
    "0.11.0-next.9",
    "0.11.0-next.10",
    "0.11.0-next.12",
    "0.11.0",
    "0.12.0-alpha",
    "0.12.0-next.0",
    "0.12.0-next.0.1",
    "0.12.0-next.9007199254740992",
    "0.12.0-next.9007199254740993",
    "0.12.0",
    "1.0.0-next.1",
    "1.0.0",
    "9007199254740992.0.0",
    "9007199254740993.0.0",
  ];
  for (let i = 0; i + 1 < ordered.length; i++) {
    assert.equal(compareVersions(ordered[i], ordered[i + 1]), -1, `${ordered[i]} < ${ordered[i + 1]}`);
    assert.equal(compareVersions(ordered[i + 1], ordered[i]), 1, `${ordered[i + 1]} > ${ordered[i]}`);
  }
  assert.equal(compareVersions("1.2.3-next.4", "1.2.3-next.4"), 0);
  for (const bad of ["1.2", "01.2.3", "1.2.3-", "1.2.3+build.1", "v1.2.3", "1.2.3-next.01"]) assert.equal(parseVersion(bad), null, bad);
});

test("setVersion changes every manifest, every pin and the lockfile together", (t) => {
  const dir = fixture(t);
  setVersion(dir, NEXT, { updateLock: fakeLock(NEXT) });
  assert.deepEqual(checkReleaseSet(dir, { tag: `rhizomatic-v${NEXT}` }).problems, []);
  const set = readReleaseSet(dir);
  for (const m of set.members) {
    assert.equal(m.manifest.version, NEXT);
    for (const [n, spec] of Object.entries(m.manifest.dependencies ?? {}))
      if (set.names.has(n)) assert.equal(spec, NEXT, `${m.manifest.name} -> ${n}`);
  }
  assert.equal(read(join(dir, "packages/algebra/package.json")).dependencies["@noble/hashes"], "^1.5.0");
});

test("setVersion puts every file back when the lockfile step fails, leaves it stale, or a later step fails", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const fail = (message) => () => {
    throw new Error(message);
  };
  assert.throws(() => setVersion(dir, NEXT, { updateLock: fail("npm install failed") }), /npm install failed/);
  assert.deepEqual(snapshot(dir), before);
  assert.throws(
    () => setVersion(dir, NEXT, { updateLock: () => {} }),
    new RegExp(`does not agree after the change[\\s\\S]*package-lock\\.json has version ${BASE.replaceAll(".", "\\.")}`),
  );
  assert.deepEqual(snapshot(dir), before);
  assert.throws(() => setVersion(dir, NEXT, { updateLock: fakeLock(NEXT), after: fail("build failed") }), /build failed/);
  assert.deepEqual(snapshot(dir), before);
});

function command(dir, argv, { porcelain = "", failAt = [], env = {} } = {}) {
  const calls = [];
  const lines = [];
  const code = releaseCommand(argv, {
    tsDir: dir,
    env,
    log: (s) => lines.push(s),
    error: (s) => lines.push(s),
    run: (cmd, args) => {
      calls.push([cmd, ...args].join(" "));
      if (args[0] === "install") fakeLock(NEXT)(dir);
      if (failAt.includes(args[0])) throw new Error(`${cmd} ${args[0]} failed`);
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
    assert.match(r.text, /A bump of a prerelease gives a stable version/);
    assert.match(r.text, /--version 0\.12\.0-next\.0/);
  }
});

test("the release command refuses a version that is invalid, not greater, or stable without --stable", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const cases = [
    [[], /Give the new version with --version/],
    [["--version"], /--version needs a value/],
    [["--version", "1.4"], /1\.4 is not a valid version/],
    [["--version", BASE], new RegExp(`not greater than the current version ${BASE.replaceAll(".", "\\.")}`)],
    [["--version", "1.4.0-next.6"], /not greater than the current version/],
    [["--version", "1.4.0"], /stable release needs the owner's word[\s\S]*--stable/],
    [["--version", NEXT, "--force"], /The argument "--force" is not known/],
    [["--version", NEXT, "extra"], /The argument "extra" is not known/],
  ];
  for (const [argv, message] of cases) {
    const r = command(dir, argv);
    assert.equal(r.code, 1, argv.join(" "));
    assert.match(r.text, message);
    assert.deepEqual(r.calls, [], argv.join(" "));
  }
  assert.equal(command(dir, ["--version", "1.4.0", "--stable", "--dry-run"]).code, 0);
  assert.equal(command(dir, [`--version=${NEXT}`, "--dry-run"]).code, 0);
  assert.deepEqual(snapshot(dir), before);
});

test("a dry run prints the plan, runs nothing and changes nothing", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const r = command(dir, ["--version", NEXT, "--dry-run"]);
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.calls, []);
  assert.deepEqual(snapshot(dir), before);
  assert.ok(r.text.includes(`Release ${BASE} -> ${NEXT}, npm dist-tag next, tag rhizomatic-v${NEXT}.`), r.text);
  assert.ok(r.text.includes(`rhizomatic-command dependencies rhizomatic-peer: ${BASE} -> ${NEXT}`), r.text);
  assert.ok(r.text.includes(`git push origin HEAD rhizomatic-v${NEXT}`), r.text);
  assert.match(r.text, /This was a dry run\. The command changed nothing\./);
});

test("--no-git --skip-gates changes the set through npm and runs no git command", (t) => {
  const dir = fixture(t);
  const r = command(dir, ["--version", NEXT, "--no-git", "--skip-gates"]);
  assert.equal(r.code, 0, r.text);
  assert.deepEqual(r.calls, ["npm install --package-lock-only --ignore-scripts --no-audit --no-fund"]);
  assert.deepEqual(checkReleaseSet(dir, { tag: `rhizomatic-v${NEXT}` }).problems, []);
});

test("the full command runs the gates, then commits, tags and pushes, in that order", (t) => {
  const dir = fixture(t);
  const r = command(dir, ["--version", NEXT]);
  assert.equal(r.code, 0, r.text);
  const message = `rhizomatic and its tier packages ${NEXT}`;
  assert.deepEqual(
    r.calls.map((c) => (c.startsWith("git add ") ? "git add" : c)),
    [
      "git status --porcelain",
      "npm run check",
      "npm install --package-lock-only --ignore-scripts --no-audit --no-fund",
      "npm run build",
      "git add",
      `git commit -m ${message}`,
      `git tag -a rhizomatic-v${NEXT} -m ${message}`,
      `git push origin HEAD rhizomatic-v${NEXT}`,
    ],
  );
  assert.equal(r.calls.find((c) => c.startsWith("git add ")).split(" ").length, 3 + 7);
});

test("a failed commit unstages and restores every file, and nothing is tagged or pushed", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const r = command(dir, ["--version", NEXT], { failAt: ["commit"] });
  assert.equal(r.code, 1);
  assert.match(r.text, /git commit failed/);
  const tail = r.calls.slice(r.calls.findIndex((c) => c.startsWith("git commit")));
  assert.equal(tail.length, 2, tail.join("\n"));
  assert.match(tail[1], /^git reset -q -- /);
  assert.equal(tail[1].split(" ").length, 4 + 7);
  assert.deepEqual(snapshot(dir), before);
});

test("when git reset also fails, the files are restored and the message gives the recovery command", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const r = command(dir, ["--version", NEXT], { failAt: ["commit", "reset"] });
  assert.equal(r.code, 1);
  assert.deepEqual(snapshot(dir), before);
  assert.match(r.text, /git reset failed, so the git index may still hold the staged release files\./);
  const recovery = r.text.split("\n").find((l) => l.startsWith("  git reset -- "));
  assert.ok(recovery, r.text);
  assert.equal(recovery.trim().split(" ").length, 3 + 7);
  assert.ok(recovery.includes(join(dir, "package-lock.json")), recovery);
  assert.ok(!r.calls.some((c) => c.startsWith("git tag") || c.startsWith("git push")), r.calls.join("\n"));
});

test("the recovery command quotes each path, so a space or a quote stays inside one word", (t) => {
  const dir = fixture(t, BASE, "rhz release'set-");
  const r = command(dir, ["--version", NEXT], { failAt: ["commit", "reset"] });
  assert.equal(r.code, 1);
  const recovery = r.text.split("\n").find((l) => l.startsWith("  git reset -- "));
  assert.ok(recovery, r.text);
  const words = spawnSync("sh", ["-c", `printf '%s\\n' ${recovery.slice("  git reset -- ".length)}`], { encoding: "utf8" });
  assert.equal(words.status, 0, words.stderr);
  const paths = words.stdout.trimEnd().split("\n");
  assert.equal(paths.length, 7, words.stdout);
  assert.ok(paths.includes(join(dir, "package-lock.json")), words.stdout);
  assert.ok(paths.every((p) => p.startsWith(dir)), words.stdout);
});

test("help does not skip the argument check in any command line", (t) => {
  const dir = fixture(t);
  assert.equal(command(dir, ["-h"]).code, 0);
  assert.equal(command(dir, ["--help"]).code, 0);
  assert.match(command(dir, ["--version", "1.4.0", "--version", "1.5.0", "-h"]).text, /--version is given twice/);
  assert.equal(command(dir, ["--version", "1.4.0", "--version", "1.5.0", "-h"]).code, 1);
  assert.equal(command(dir, ["-h", "--bogus"]).code, 1);
  const check = (argv) => checkMain(argv, { tsDir: dir, log: () => {}, error: () => {} });
  assert.equal(check(["-h"]), 0);
  assert.equal(check(["check", "--help"]), 0);
  assert.equal(check(["-h", "--tga", "x"]), 1);
  assert.equal(check(["-h", "--tag", "a", "--tag", "b"]), 1);
});

test("the release command does not run when GIT_DIR or GIT_WORK_TREE is set", (t) => {
  const dir = fixture(t);
  for (const env of [{ GIT_DIR: "/elsewhere/.git" }, { GIT_WORK_TREE: "/elsewhere" }]) {
    const r = command(dir, ["--version", NEXT], { env });
    assert.equal(r.code, 1);
    assert.deepEqual(r.calls, []);
    assert.match(r.text, new RegExp(`${Object.keys(env)[0]} is set, so git could act on another repository\\.`));
  }
  assert.equal(command(dir, ["--version", NEXT, "--no-git", "--skip-gates"], { env: { GIT_DIR: "/elsewhere/.git" } }).code, 0);
});

// Every git process of a test runs with no inherited GIT_* variable and no global or system
// configuration, and writes only after it proves that the repository is the temporary directory.
function tempGit(dir, ceiling = dirname(dir)) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CEILING_DIRECTORIES: ceiling });
  const raw = (args) => spawnSync("git", args, { cwd: dir, encoding: "utf8", env });
  const git = (...args) => {
    if (args[0] !== "init" && args[0] !== "rev-parse") {
      const top = raw(["rev-parse", "--show-toplevel"]);
      assert.equal(top.status, 0, top.stderr);
      assert.equal(realpathSync(top.stdout.trim()), realpathSync(dir), "git must act on the temporary directory only");
    }
    const r = raw(args);
    if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
    return r.stdout.trim();
  };
  return git;
}

test("a test git helper refuses to act on a repository other than its temporary directory", (t) => {
  const dir = fixture(t);
  const outer = tempGit(dir);
  outer("init", "-q");
  const sub = join(dir, "packages/peer");
  const git = tempGit(sub, dirname(dir));
  assert.throws(() => git("status", "--porcelain"), /git must act on the temporary directory only/);
});

test("a test git helper ignores the caller's GIT_DIR and GIT_WORK_TREE", (t) => {
  const callerDir = fixture(t);
  const caller = tempGit(callerDir);
  caller("init", "-q");
  caller("config", "user.email", "test@example.invalid");
  caller("config", "user.name", "test");
  caller("add", "-A");
  caller("commit", "-q", "--no-verify", "-m", "caller");
  const head = caller("rev-parse", "HEAD");
  const saved = { GIT_DIR: process.env.GIT_DIR, GIT_WORK_TREE: process.env.GIT_WORK_TREE };
  process.env.GIT_DIR = join(callerDir, ".git");
  process.env.GIT_WORK_TREE = callerDir;
  try {
    const dir = fixture(t);
    const git = tempGit(dir);
    git("init", "-q");
    git("config", "user.email", "test@example.invalid");
    git("config", "user.name", "test");
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "fixture");
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  assert.equal(caller("rev-parse", "HEAD"), head);
  assert.equal(caller("status", "--porcelain"), "");
});

test("a pre-commit hook that rejects the commit leaves a clean git tree with the old bytes", (t) => {
  const dir = fixture(t);
  const git = tempGit(dir);
  git("init", "-q");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "test");
  git("config", "core.hooksPath", ".git/hooks");
  git("config", "commit.gpgsign", "false");
  git("add", "-A");
  git("commit", "-q", "--no-verify", "-m", "fixture");
  writeFileSync(join(dir, ".git/hooks/pre-commit"), "#!/bin/sh\necho rejected >&2\nexit 1\n");
  chmodSync(join(dir, ".git/hooks/pre-commit"), 0o755);
  const before = snapshot(dir);
  const lines = [];
  const code = releaseCommand(["--version", NEXT, "--skip-gates"], {
    tsDir: dir,
    env: {},
    log: (s) => lines.push(s),
    error: (s) => lines.push(s),
    run: (cmd, args) => {
      if (cmd === "npm") return fakeLock(NEXT)(dir);
      if (args[0] === "push" || args[0] === "tag") throw new Error("this test never tags or pushes");
      git(...args);
    },
    out: (_cmd, args) => git(...args),
  });
  assert.equal(code, 1, lines.join("\n"));
  assert.match(lines.join("\n"), /rejected/);
  assert.equal(git("status", "--porcelain"), "");
  assert.deepEqual(snapshot(dir), before);
  assert.equal(git("tag", "--list"), "");
});

test("the command refuses a dirty git tree before it changes anything", (t) => {
  const dir = fixture(t);
  const before = snapshot(dir);
  const r = command(dir, ["--version", NEXT], { porcelain: " M README.md" });
  assert.equal(r.code, 1);
  assert.match(r.text, /The git tree is not clean/);
  assert.deepEqual(r.calls, ["git status --porcelain"]);
  assert.deepEqual(snapshot(dir), before);
});
