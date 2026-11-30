// SPEC-19 stage D: the Rust workspace checks of tools/check-rust-workspace.mjs, on the live
// workspace and on fixture workspaces that Cargo reads and builds.
//   node --test tools/check-rust-workspace.test.mjs
// The D-10 fixture is a workspace of five empty packages in the layout of the real one: the peer
// package declares `wrong-holders`, the facade forwards it and turns it on for its tests. Cargo
// builds it in a temporary directory with its own target directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { rustLayout, rustMap, rustSource } from './package-boundary-scan.mjs';
import {
  cargo, checkFeatureOff, checkFormatCoverage, checkOneForm, checkOutsideNamesFacadeOnly, checkWorkspaceMembers,
  libraryFeatures, observeFeatures, oneFormFiles,
} from './check-rust-workspace.mjs';

const root = resolve(import.meta.dirname, '..');
const rust = join(root, rustSource.directory);
const metadataOf = (directory, env) => JSON.parse(cargo(['metadata', '--format-version', '1', '--no-deps'], { cwd: directory, env }).stdout);

test('the live workspace: every package is a default member, and crates/ holds members only (D-3)', () => {
  const metadata = metadataOf(rust);
  assert.equal(metadata.workspace_members.length, 5);
  assert.deepEqual(checkWorkspaceMembers(metadata, rust), []);
});

test('the live workspace: cargo fmt --check reaches every file of every member (D-3)', () => {
  assert.deepEqual(checkFormatCoverage(cargo(['fmt', '--check', '--', '--verbose'], { cwd: rust }).stdout, root), []);
});

test('a formatter run that does not reach a file of a member is refused (D-3)', () => {
  const output = cargo(['fmt', '--check', '--', '--verbose'], { cwd: rust }).stdout;
  const missing = rustSource.sourcePath('store_fresh');
  const without = output.split('\n').filter(l => !l.endsWith(missing.split('/').slice(-4).join('/'))).join('\n');
  assert.deepEqual(checkFormatCoverage(without, root), [`cargo fmt does not format ${missing}: every member's files must be in the formatter's reach (D-3)`]);
});

test('the live workspace: one path form, and tests, examples and tools name only the facade (D-4, D-5)', () => {
  const files = oneFormFiles(root);
  assert.deepEqual(checkOneForm(files.read), []);
  assert.deepEqual(checkOutsideNamesFacadeOnly(files.outside, root), []);
});

test('a tier crate path in a file of a member, or a facade root line that is not a module re-export of the map, is refused (D-4, D-5)', () => {
  const live = oneFormFiles(root).read;
  const planted = (path, text) => p => (p === path ? text : live(p));
  const views = rustSource.sourcePath('store_views');
  assert.match(checkOneForm(planted(views, live(views) + 'use rhizomatic_algebra::types::Delta;\n')).join('\n'), /store_views\.rs:\d+ names a tier crate: use rhizomatic_algebra::types::Delta;/);
  const facade = rustSource.facadeRoot;
  for (const line of ['pub use rhizomatic_algebra::reactor;', 'pub use rhizomatic_store::store_internal::advance_capture;', 'pub use rhizomatic_peer::*;'])
    assert.match(checkOneForm(planted(facade, live(facade) + line + '\n')).join('\n'), /src\/lib\.rs:\d+ names a tier crate outside a module re-export/, line);
});

test('a test that names a tier crate is refused; a line comment is not read (D-5)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rust-one-form-'));
  try {
    const file = join(dir, 'probe.rs');
    writeFileSync(file, '// rhizomatic_peer::reactor is what the facade re-exports\nuse rhizomatic::reactor::Reactor;\n');
    assert.deepEqual(checkOutsideNamesFacadeOnly([file], dir), []);
    writeFileSync(file, 'use rhizomatic_peer::reactor::Reactor;\n');
    assert.deepEqual(checkOutsideNamesFacadeOnly([file], dir), ['probe.rs:1 names a tier crate: use rhizomatic_peer::reactor::Reactor;. Tests, examples and tools use the facade\'s paths (rhizomatic::) (D-5)']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// A fixture workspace in the layout of the real one. `changes` maps a path to its text. The root
// file of each package is where the Rust map puts it, relative to the fixture directory.
const fixtureLayout = rustLayout({ ...rustMap, directory: '.', packages: { ...rustMap.packages, extra: 'extra' }, modules: { ...rustMap.modules, extra: [] } });
const rootOf = crate => fixtureLayout.packageRoots[fixtureLayout.map.packages[crate]];
function fixture(changes = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rust-workspace-'));
  const member = (name, deps, extra = '') => `[package]\nname = "rhizomatic-${name}"\nversion = "0.0.0"\nedition = "2021"\npublish = false\nautotests = false\n\n[dependencies]\n${deps.map(d => `rhizomatic-${d} = { path = "../${d}" }`).join('\n')}\n${extra}`;
  const files = {
    'Cargo.toml': '[package]\nname = "rhizomatic"\nversion = "0.0.0"\nedition = "2021"\npublish = false\nautotests = false\n\n[workspace]\nmembers = ["crates/algebra", "crates/store", "crates/peer", "crates/command"]\ndefault-members = ["crates/algebra", "crates/store", "crates/peer", "crates/command", "."]\nresolver = "2"\n\n[dependencies]\nrhizomatic-algebra = { path = "crates/algebra" }\nrhizomatic-store = { path = "crates/store" }\nrhizomatic-peer = { path = "crates/peer" }\nrhizomatic-command = { path = "crates/command" }\n\n[features]\nwrong-holders = ["rhizomatic-peer/wrong-holders"]\n\n[dev-dependencies]\nrhizomatic = { path = ".", features = ["wrong-holders"] }\n\n[[test]]\nname = "witness"\npath = "tests/witness.rs"\n',
    [rootOf('facade')]: 'pub use rhizomatic_peer::views;\n',
    'tests/witness.rs': '#[test]\nfn the_quirk_is_there() {\n    rhizomatic::views::quirk();\n}\n',
    'crates/algebra/Cargo.toml': member('algebra', []),
    [rootOf('algebra')]: '',
    'crates/store/Cargo.toml': member('store', ['algebra']),
    [rootOf('store')]: '',
    'crates/peer/Cargo.toml': member('peer', ['algebra', 'store'], '\n[features]\nwrong-holders = []\n'),
    [rootOf('peer')]: 'pub mod views {\n    #[cfg(feature = "wrong-holders")]\n    pub fn quirk() {}\n    pub fn read() {}\n}\n',
    'crates/command/Cargo.toml': member('command', ['algebra', 'peer']),
    [rootOf('command')]: '',
    ...changes,
  };
  for (const [path, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return { dir, env: { CARGO_TARGET_DIR: join(dir, 'target') }, done: () => rmSync(dir, { recursive: true, force: true }) };
}
const withFixture = (changes, body) => {
  const f = fixture(changes);
  try { return body(f); } finally { f.done(); }
};

test('the fixture workspace: wrong-holders is off in the feature-off clippy of every package and on in the witness build (D-10)', () => {
  withFixture({}, ({ dir, env }) => assert.deepEqual(observeFeatures(dir, { env }), { off: [], on: [] }));
});

test('a dependency in command that turns wrong-holders on makes the feature-off gate fail (D-10)', () => {
  const planted = '[package]\nname = "rhizomatic-command"\nversion = "0.0.0"\nedition = "2021"\npublish = false\nautotests = false\n\n[dependencies]\nrhizomatic-algebra = { path = "../algebra" }\nrhizomatic-peer = { path = "../peer", features = ["wrong-holders"] }\n';
  withFixture({ 'crates/command/Cargo.toml': planted }, ({ dir, env }) => {
    const { off } = observeFeatures(dir, { env });
    assert.ok(off.includes('the feature-off clippy compiled rhizomatic-peer with the feature wrong-holders: a dependency turns it on (D-10)'), off.join('\n'));
  });
});

test('default members that are not the workspace are refused (D-3), and a feature-off clippy that does not check every package fails (D-10)', () => {
  const defaults = '["crates/algebra", "crates/store", "crates/peer", "crates/command", "."]';
  const base = fixture();
  const facade = readFileSync(join(base.dir, 'Cargo.toml'), 'utf8');
  base.done();
  // Without command among the default members, clippy still checks it as a dependency of the
  // facade, with the workspace wrapper; the metadata check refuses the selection.
  withFixture({ 'Cargo.toml': facade.replace(defaults, '["crates/algebra", "crates/store", "crates/peer", "."]') }, ({ dir, env }) => {
    assert.deepEqual(observeFeatures(dir, { env }).off, []);
    assert.deepEqual(checkWorkspaceMembers(metadataOf(dir, env), dir), ['the workspace member rhizomatic-command is not a default member, so a plain cargo command skips it (D-3)']);
  });
  withFixture({ 'Cargo.toml': facade.replace(defaults, '["crates/algebra", "crates/store"]') }, ({ dir, env }) =>
    assert.deepEqual(observeFeatures(dir, { env }).off.sort(), ['rhizomatic', 'rhizomatic-command', 'rhizomatic-peer'].map(name => `the feature-off clippy did not check the library of ${name}; it must cover the workspace (D-10)`).sort()));
  withFixture({ 'Cargo.toml': facade.replace(', "."]', ']') }, ({ dir, env }) =>
    assert.match(checkWorkspaceMembers(metadataOf(dir, env), dir).join('\n'), /the workspace member rhizomatic is not a default member/));
});

test('a directory under crates/ that is not a member is refused (D-3)', () => {
  withFixture({ 'crates/extra/Cargo.toml': '[package]\nname = "extra"\nversion = "0.0.0"\nedition = "2021"\n\n[workspace]\n', [rootOf('extra')]: '' }, ({ dir, env }) =>
    assert.deepEqual(checkWorkspaceMembers(metadataOf(dir, env), dir), ['crates/extra is not a workspace member (D-3)']));
});

test('the features are read per package from the compiler-artifact messages (D-10)', () => {
  const line = (pkg, kind, features) => JSON.stringify({ reason: 'compiler-artifact', package_id: `path+file:///w/${pkg}#${pkg}@0.1.0`, target: { kind: [kind] }, features });
  const features = libraryFeatures([line('rhizomatic-peer', 'lib', []), line('rhizomatic-peer', 'test', ['wrong-holders']), line('rhizomatic', 'cdylib', [])].join('\n'));
  assert.deepEqual([...features], [['rhizomatic-peer', [[]]], ['rhizomatic', [[]]]]);
  assert.deepEqual(checkFeatureOff(features, ['rhizomatic', 'rhizomatic-peer']), []);
});
