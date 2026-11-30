// SPEC-19 D-13: the Rust source map against the disk, the one Rust file that reads Rust source by
// path, the #[path] attributes of the Rust tests, and the path literals of the tools.
//   node --test tools/check-rust-source-map.test.mjs
// This file plants each refused form on purpose, so the scan of path literals exempts it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkRustSourceMap, rustLayout, rustMap, rustOwnSourceReads, rustSource, rustRelative, rustWorkspaceInputs } from './package-boundary-scan.mjs';

const repository = new URL('../', import.meta.url).pathname;
test('the live tree matches the Rust source map', () => {
  checkRustSourceMap(repository);
  assert.equal(rustSource.modules.length, 79);
  assert.deepEqual(rustSource.crates, ['algebra', 'store', 'peer', 'command', 'facade']);
  assert.deepEqual(rustWorkspaceInputs(), rustSource.manifests.concat(rustSource.sourceRoots).map(p => rustRelative(p)));
  assert.equal(rustSource.crateOf('wasm'), 'facade');
  assert.equal(rustSource.crateOf('pack'), 'store');
});

// Small trees: three modules, the shared read file and one test, in the one-crate layout and in
// the workspace layout of D3 (four members under crates/, the facade at the root). Each tree has
// the root file of every package and a shared read file written from its own map.
const smallModules = { algebra: ['delta'], store: [], peer: ['reactor'], command: [], facade: ['lib'] };
const small = rustLayout({ ...rustMap, packages: Object.fromEntries(Object.keys(rustMap.packages).map(c => [c, 'rhizomatic'])), crateDirectory: () => '.', modules: smallModules });
const smallWorkspace = rustLayout({ ...rustMap, packages: { algebra: 'rhizomatic-algebra', store: 'rhizomatic-store', peer: 'rhizomatic-peer', command: 'rhizomatic-command', facade: 'rhizomatic' }, crateDirectory: c => c === 'facade' ? '.' : `crates/${c}`, modules: smallModules });
const concat = (layout, path) => `concat!(env!("CARGO_MANIFEST_DIR"), "/${rustRelative(path, layout)}")`;
const ownText = layout => [
  `pub const SOURCE_DIRS: &[&str] = &[${layout.sourceRoots.map(r => concat(layout, r)).join(', ')}];`,
  `pub const CRATE_ROOTS: &[&str] = &[${[...new Set(Object.values(layout.packageRoots))].sort().map(r => concat(layout, r)).join(', ')}];`,
  `pub const REACTOR_RS: &str = ${concat(layout, layout.sourcePath('reactor'))};`,
].join('\n') + '\n';
const own = ownText(small);
const treeOf = layout => (changes = {}) => {
  const at = (key) => layout.modules.includes(key) ? layout.sourcePath(key) : key;
  const dir = mkdtempSync(join(tmpdir(), 'rhz-rust-map-'));
  const files = {
    ...Object.fromEntries(Object.values(layout.packageRoots).map(r => [r, ''])),
    delta: '', reactor: '',
    [rustOwnSourceReads.file]: ownText(layout),
    [`${layout.directory}/tests/private.rs`]: `#[path = "../${rustRelative(layout.sourcePath('delta'), layout)}"]\nmod delta;\n`,
    'tools/ok.mjs': "const where = 'implementations/rust';\n",
    ...changes,
  };
  for (const [key, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(dir, at(key))), { recursive: true });
    writeFileSync(join(dir, at(key)), text);
  }
  return dir;
};
const tree = treeOf(small);
const refuses = (changes, error, layout = small) => {
  const dir = treeOf(layout)(changes);
  try { assert.throws(() => checkRustSourceMap(dir, layout), error); } finally { rmSync(dir, { recursive: true, force: true }); }
};
test('a small tree passes in the one-crate layout and in the workspace layout of D3', () => {
  for (const layout of [small, smallWorkspace]) {
    const dir = treeOf(layout)();
    try { checkRustSourceMap(dir, layout); } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  assert.equal(Object.keys(smallWorkspace.packageRoots).length, 5);
});
test('in the workspace layout, the check refuses a missing member root, a shared read file of the one crate, and a #[path] into the old root', () => {
  refuses({ [smallWorkspace.packageRoots['rhizomatic-peer']]: null }, /crates\/peer\/src\/lib\.rs: the Rust map names a file that does not exist/, smallWorkspace);
  refuses({ [rustOwnSourceReads.file]: own }, /SOURCE_DIRS reads .*, but the map gives .*crates\/algebra\/src/, smallWorkspace);
  refuses({ [`${smallWorkspace.directory}/tests/private.rs`]: '#[path = "../src/delta.rs"]\nmod delta;\n' }, /names implementations\/rust\/src\/delta\.rs, but the Rust map puts delta at implementations\/rust\/crates\/algebra\/src\/delta\.rs/, smallWorkspace);
});
const srcRoot = small.sourceRoots[0];
for (const [name, changes, error] of [
  ['a module file that the map does not name', { [`${srcRoot}/mystery.rs`]: '' }, /mystery\.rs: a file in a Rust source root that the Rust map does not name/],
  ['a directory in a source root', { [`${srcRoot}/nested/x.rs`]: '' }, /nested: a file in a Rust source root that the Rust map does not name/],
  ['a module of the map with no file', { reactor: null }, /reactor\.rs: the Rust map names a file that does not exist/],
  ['a shared read constant with the wrong path', { [rustOwnSourceReads.file]: own.replace('/reactor.rs"', '/delta.rs"') }, /REACTOR_RS reads \S+delta\.rs, but the map gives \S+reactor\.rs/],
  ['a shared read constant in another form', { [rustOwnSourceReads.file]: own + 'pub const EXTRA: &str = "x";\n' }, /must hold exactly the constants CRATE_ROOTS, REACTOR_RS, SOURCE_DIRS/],
  ['a #[path] that names a file the map puts elsewhere', { [`${small.directory}/tests/private.rs`]: '#[path = "../elsewhere/delta.rs"]\nmod delta;\n' }, /private\.rs: #\[path = "\.\.\/elsewhere\/delta\.rs"\] names \S+, but the Rust map puts delta at/],
  ['a conditional path attribute', { [`${small.directory}/tests/private.rs`]: '#[cfg_attr(test, path = "../x/delta.rs")]\nmod delta;\n' }, /a path attribute in a form that the Rust map check does not read/],
  ['implementations/rust/src in a tool', { 'tools/bad.mjs': "const p = 'implementations/rust/src/sign.rs';\n" }, /tools\/bad\.mjs names implementations\/rust\/src/],
  ['a module file in a tool', { 'tools/bad.mjs': "const p = join(copy, 'crates/algebra/src/delta.rs');\n" }, /tools\/bad\.mjs names a Rust module file/],
  ['a source root joined from parts', { 'tools/bad.mjs': "for (const name of ['src', 'tests']) copy(name);\n" }, /tools\/bad\.mjs names a source root in a string/],
  ['a source root in a template', { 'tools/bad.mjs': 'const dir = `${rust}/src`;\n' }, /tools\/bad\.mjs names a source root in a string/],
  ['a source root in a Rust test', { [`${small.directory}/tests/other.rs`]: 'const D: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/src");\n' }, /tests\/other\.rs names a source root in a string/],
  ['a module file in CI', { '.github/workflows/x.yml': 'run: cat implementations/rust/crates/peer/src/reactor.rs\n' }, /x\.yml names a Rust module file/],
  ['a module file in the agent rules', { 'docs/process/rules.md': 'Read `src/delta.rs` first.\n' }, /rules\.md names a Rust module file/],
  ['a bare src word in a block run step', { '.github/workflows/x.yml': 'jobs:\n  rust:\n    steps:\n      - run: |\n          cargo test\n          find src -type f\n' }, /x\.yml names a source root as a shell word: find src -type f/],
  ['a bare src word in a block run step with a header comment', { '.github/workflows/x.yml': 'jobs:\n  rust:\n    steps:\n      - run: | # list Rust sources\n          find src -type f\n' }, /x\.yml names a source root as a shell word: find src -type f/],
  ...['|-', '|+', '>-', '|2', '>'].map(header => [`a bare src word in a block run step with the header ${header}`, { '.github/workflows/x.yml': `jobs:\n  rust:\n    steps:\n      - run: ${header}\n          find src -type f\n` }, /x\.yml names a source root as a shell word: find src -type f/]),
  ['a run header that the gate does not read', { '.github/workflows/x.yml': 'jobs:\n  rust:\n    steps:\n      - run: |x\n          find src -type f\n' }, /a run: header in a form that the Rust path check does not read: - run: \|x/],
  ['an inline run step that continues on the next line', { '.github/workflows/x.yml': 'jobs:\n  rust:\n    steps:\n      - run: cargo fmt --check &&\n          find src -type f\n      - name: next\n' }, /x\.yml: an inline run: command that continues on the next line.*: find src -type f/],
  ['a bare src word in an inline run step', { '.github/workflows/x.yml': 'jobs:\n  rust:\n    steps:\n      - run: ls ./src/delta.rs\n' }, /x\.yml names a source root as a shell word: ls \.\/src\/delta\.rs/],
  ['a bare src word in a shell script', { 'tools/x.sh': 'cd implementations/rust && wc -l src/*\n' }, /x\.sh names a source root as a shell word/],
  ['a bare src word in a command string of a tool', { 'tools/bad.mjs': "execSync('cd implementations/rust && find src -name x');\n" }, /bad\.mjs names a source root as a shell word of a command string/],
]) test(`the Rust map check refuses ${name}`, () => refuses(changes, error));
test('TypeScript paths, prose and a src word outside a command are not Rust source paths', () => {
  const dir = tree({ 'tools/ts.mjs': 'const a = "../src/index.js"; const b = join(ts, "src/storage/store.ts"); test("a file outside its src fails");\nexecSync("cd implementations/ts && tsc src/index.ts");\n', 'docs/process/ts.md': 'Put no test hook in `src`.\n', '.github/workflows/x.yml': 'jobs:\n  ts:\n    name: src checks\n    steps:\n      - run: npm run check\n        working-directory: implementations/ts\n      - name: next\n        run: npm test\n' });
  try { checkRustSourceMap(dir, small); } finally { rmSync(dir, { recursive: true, force: true }); }
});
