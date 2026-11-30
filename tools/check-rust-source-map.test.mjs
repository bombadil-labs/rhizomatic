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

// A small tree in the one-crate layout: three modules, the shared read file and one test.
const small = rustLayout({ ...rustMap, modules: { algebra: ['delta'], store: [], peer: ['reactor'], command: [], facade: ['lib'] } });
const own = readFileSync(join(repository, rustOwnSourceReads.file), 'utf8');
const at = (key) => key === 'root' ? small.facadeRoot : small.modules.includes(key) ? small.sourcePath(key) : key;
const tree = (changes = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'rhz-rust-map-'));
  const files = {
    root: '', delta: '', reactor: '',
    [rustOwnSourceReads.file]: own,
    [`${small.directory}/tests/private.rs`]: `#[path = "../${rustRelative(small.sourcePath('delta'))}"]\nmod delta;\n`,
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
const refuses = (changes, error) => {
  const dir = tree(changes);
  try { assert.throws(() => checkRustSourceMap(dir, small), error); } finally { rmSync(dir, { recursive: true, force: true }); }
};
test('a small tree in the layout of the map passes', () => {
  const dir = tree();
  try { checkRustSourceMap(dir, small); } finally { rmSync(dir, { recursive: true, force: true }); }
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
]) test(`the Rust map check refuses ${name}`, () => refuses(changes, error));
test('TypeScript paths and prose in Markdown are not Rust source paths', () => {
  const dir = tree({ 'tools/ts.mjs': 'const a = "../src/index.js"; const b = join(ts, "src/storage/store.ts");\n', 'docs/process/ts.md': 'Put no test hook in `src`.\n' });
  try { checkRustSourceMap(dir, small); } finally { rmSync(dir, { recursive: true, force: true }); }
});
