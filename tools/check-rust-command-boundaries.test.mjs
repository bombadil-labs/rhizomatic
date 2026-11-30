import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { validateRustBoundaries, validateRustCrates, compareRustFacade, rustFacadeRecord, rustLibraries, buildRustInventoryGenerator, generateRustInventory, buildRustFacadeLibrary } from './check-rust-command-boundaries.mjs';
import { rustLayout, rustMap, rustRelative, rustSource } from './package-boundary-scan.mjs';
const boundaries = JSON.parse(readFileSync(new URL('../contracts/command/BOUNDARIES.json', import.meta.url)));
// The one-crate layout of the map: every module in the package rhizomatic, in one source root.
// The fixtures of one crate use it, whatever the live layout is.
const oneCrate = rustLayout({ ...rustMap, packages: Object.fromEntries(Object.keys(rustMap.packages).map(c => [c, 'rhizomatic'])), crateDirectory: () => '.' });
const oneRoot = oneCrate.sourceRoots[0];
let binary;
const generate = async tree => {
  binary ??= await buildRustInventoryGenerator();
  const root = mkdtempSync(join(tmpdir(), 'rhz-rust-boundary-'));
  for (const [path, content] of Object.entries(tree)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  try { return await generateRustInventory(binary, root); } finally { rmSync(root, { recursive: true, force: true }); }
};
const fixture = files => generate({
  [`${oneCrate.directory}/Cargo.toml`]: '[package]\nname="rhizomatic"\nversion="0.0.0"\nedition="2021"\n[dependencies]\nblake3="1"\n',
  [oneCrate.facadeRoot]: '',
  ...Object.fromEntries(Object.entries(files).map(([name, content]) => [`${oneRoot}/${name}.rs`, content])),
});
const check = actual => validateRustBoundaries(actual, null, boundaries, { compareInventory: false, layout: oneCrate });
const negatives = [
  ['nonliteral include payload', { delta: 'fn bad() { let _ = include_str!(concat!("hidden", "path")); }' }, /nonliteral include_str/],
  ['printed ambient access', { delta: 'fn bad() { println!("{:?}", std::env::vars()); }' }, /ambient capability/],
  ['test-gated upward dependency', { delta: '#[cfg(test)] #[test] fn bad() { crate::command::call(); }', command: 'pub fn call() {}' }, /forbidden Rust dependency/],

  ["custom derive expansion", {"delta": "#[derive(hidden::Injected)] pub struct Example;"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["custom attribute expansion", {"delta": "#[hidden::inject] pub fn ordinary() {}"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["conditional attribute expansion", {"delta": "#[cfg_attr(any(), hidden::inject)] pub fn ordinary() {}"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["conditional derive expansion", {"delta": "#[cfg_attr(any(), derive(hidden::Injected))] pub struct Example;"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["nonliteral documentation expansion", {"delta": "#[doc = include_str!(\"unread\")] pub fn ordinary() {}"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["inner attribute expansion", {"delta": "#![hidden::inject]\npub fn ordinary() {}"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["nonliteral cfg expansion", {"delta": "#[cfg(target_arch = concat!(\"wasm\", \"32\"))] pub fn ordinary() {}"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ["nonliteral allow expansion", {"delta": "#[allow(dead_code, reason = concat!(\"a\", \"b\"))] pub fn ordinary() {}"}, /unsupported.*(attribute|derive|cfg|allow)/],
  ['extern crate alias', { delta: 'extern crate std as ambient; pub fn bad() { let _ = ambient::env::var("x"); }' }, /ambient capability|unsupported.*extern/],
  ['matches pattern upward dependency', { delta: 'pub fn bad() { let value = None; let _ = matches!(value, Some(crate::command::Kind::A)); }', command: 'pub enum Kind { A }' }, /forbidden Rust dependency/],
  ['redirected production module', { lib: '#[path="../../../external.rs"] pub mod command;', '../../../external': 'pub fn hidden() { let _ = std::env::var("x"); }' }, /unsupported.*path|module.*path|redirect/],
  ['conditional redirected production module', { lib: '#[cfg_attr(not(target_arch="wasm32"), path="../../../external.rs")] pub mod command;', '../../../external': 'pub fn hidden() { let _ = std::env::var("x"); }', command: 'pub fn ordinary() {}' }, /unsupported.*path|module.*path|redirect/],
  ['foreign host interface', { delta: 'extern "C" { pub fn hidden_host_read() -> u32; }' }, /unsupported.*foreign|unsupported.*extern|host/],
  ['upward function', { delta: 'pub fn bad() { crate::command::call(); }' }, /forbidden Rust dependency/],
  ['local upward alias', { delta: 'fn bad() { use crate::command::call as hidden; hidden(); }' }, /forbidden Rust dependency/],
  ['relative upward path', { delta: 'fn bad() { super::command::call(); }' }, /forbidden Rust dependency|unsupported/],
  ['upward type', { delta: 'pub struct Bad { pub command: crate::command::Command }' }, /forbidden Rust dependency/],
  ['path observation', { delta: 'fn bad() { std::path::Path::exists(std::path::Path::new("x")); }' }, /ambient capability/],
  ['qualified environment', { delta: 'fn bad() { std::env::var("SECRET"); }' }, /ambient capability/],
  ['local filesystem alias', { delta: 'fn bad() { use std::fs as hidden; hidden::read("x"); }' }, /ambient capability/],
  ['local clock alias', { delta: 'fn bad() { use std::time::SystemTime as Hidden; Hidden::now(); }' }, /ambient capability/],
  ['macro hidden environment', { delta: 'fn bad() { let _ = format!("{:?}", std::env::vars()); }' }, /ambient capability/],
  ['cfg hidden host', { delta: '#[cfg(target_arch="wasm32")] fn bad() { std::fs::read("x"); }' }, /ambient capability/],
  ['pure federation filesystem', { peer_state: 'fn validate() { std::fs::read("x"); }' }, /ambient capability/],
  ['pure call to host adapter', { peer_state: 'fn validate() { crate::durable_state::write_durable_peer_state(); }' }, /reaches host adapter/],
  ['aggregate host alias', { lib: 'pub mod durable_state; pub mod peer_state; pub use durable_state::write_durable_peer_state;', durable_state: 'pub fn write_durable_peer_state() {}', peer_state: 'fn validate() { use crate::write_durable_peer_state as write; write(); }' }, /reaches host adapter/],
  ['unknown external import', { delta: 'use mystery::compute; fn bad() { compute(); }' }, /unsupported unresolved import/],
  ['crypto outside intrinsic', { command: 'use blake3::hash; fn bad() { hash(b"x"); }' }, /ambient capability/],
  ['glob import', { delta: 'use std::fs::*;' }, /glob import/],
  ['unknown macro', { delta: 'fn bad() { mystery!(); }' }, /macro/],
  ['unmapped source', { mystery: 'pub fn mystery() {}' }, /unclassified|unknown|unsupported/],
  ['shared cells outside the conformance runner', { delta: 'pub fn bad() { let _ = std::rc::Rc::new(std::cell::RefCell::new(0u8)); }' }, /ambient capability/],
  ['a Cell in the conformance runner', { store_conformance: 'pub fn bad() { let _ = std::cell::Cell::new(0u8); }' }, /ambient capability/],
  ['a Mutex in the conformance runner', { store_conformance: 'pub fn bad() { let _ = std::sync::Mutex::new(0u8); }' }, /ambient capability/],
  ['catching a panic in the conformance runner', { store_conformance: 'pub fn bad() { let _ = std::panic::catch_unwind(|| 0u8); }' }, /ambient capability/],
];
for (const [name, files, error] of negatives) test(`real Rust source rejects ${name}`, async () => {
  await assert.rejects(async () => check(await fixture(files)), error);
});
for (const [name, files] of [
  ["builtin derives", {"delta": "#[derive(Debug,Clone,Copy,Default,PartialEq,Eq,PartialOrd,Ord,Hash)] pub struct Example { pub value: u32 }"}],
  ["nested builtin attributes", {"delta": "#[cfg_attr(not(target_arch=\"wasm32\"), allow(dead_code, reason=\"fixture\"))] #[doc=\"fixture\"] pub fn ordinary() {}"}],
  ["builtin inner attribute", {"delta": "#![allow(dead_code)]\npub fn ordinary() {}"}],
  ['ordinary intrinsic', { delta: 'pub fn pure() { let _ = std::collections::BTreeSet::<u8>::new(); }' }],
  ['declared file function', { durable_state: 'pub fn write_durable_peer_state() { use std::fs; let _ = fs::read("explicit"); }' }],
  ['local downward alias', { command_data: 'fn pure() { use crate::delta::canonical_bytes as bytes; bytes(); }' }],
  ['root compatibility reexport', { lib: 'pub mod command; pub use command::Command;', command: 'pub struct Command;' }],
  ["the conformance runner's call log", { store_conformance: 'pub fn log() { let _ = std::rc::Rc::new(std::cell::RefCell::new(0u8)); }' }],
]) test(`real Rust source permits ${name}`, async () => check(await fixture(files)));
test('live structural inventory detects missing, stale, duplicate, invalid and removed classifications', async () => {
  const actual = await fixture({ delta: 'pub fn pure() {}' });
  validateRustBoundaries(actual, actual, boundaries, { layout: oneCrate });
  for (const mutate of [
    j => j.exports.pop(), j => j.exports.push(j.exports[0]),
    j => { j.exports[0].owner = 'command'; }, j => { j.exports[0].classification = 'unknown'; },
    j => { j.exports[0].contract = 'unknown'; }, j => { j.exports[0].semantics = ''; },
    j => j.exports.push({ ...j.exports[0], id: 'rust:delta:removed' }),
    j => j.dependencies.push({ form: 'stale' }),
  ]) { const changed = structuredClone(actual); mutate(changed); assert.throws(() => validateRustBoundaries(actual, changed, boundaries, { layout: oneCrate })); }
});

test('named API contracts must declare the actual semantic owner', async () => {
  const actual = await fixture({ delta: 'pub fn pure() {}' });
  const inventory = structuredClone(actual);
  inventory.exports[0].contract = 'rhizomatic.test/1';
  const api = [{ id: 'rhizomatic.test/1', owners: ['delta'], semantics: 'Explicit input canonicalization.' }];
  validateRustBoundaries(actual, inventory, boundaries, { api, layout: oneCrate });
  assert.throws(() => validateRustBoundaries(actual, inventory, boundaries, { api: [{ ...api[0], owners: ['command'] }], layout: oneCrate }), /invalid Rust export/);
  assert.throws(() => validateRustBoundaries(actual, inventory, boundaries, { api: [...api, ...api], layout: oneCrate }), /invalid named/);
});

test('new public associated constants cannot pass an unchanged export inventory', async () => {
  const before = await fixture({ delta: 'pub struct Example; impl Example {}' });
  const after = await fixture({ delta: 'pub struct Example; impl Example { pub const CALLBACK: fn() = || {}; }' });
  assert(after.exports.some(e => e.symbol === 'Example::CALLBACK'));
  assert.throws(() => validateRustBoundaries(after, before, boundaries, { layout: oneCrate }), /unclassified public Rust export/);
});
test('a public union is inventoried or refused as unsupported syntax', async () => {
  let actual;
  try { actual = await fixture({ delta: 'pub union Example { pub value: u32, pub other: i32 }' }); }
  catch (error) { assert.match(String(error), /unsupported.*union/); return; }
  assert(actual.exports.some(e => e.symbol === 'Example' && e.definition === 'union'));
});

// The internal functions of SPEC-19 PK-13 against a small record (contracts/command/rust-internal.json).
const internalRecord = {
  format: 'rhizomatic-rust-internal-functions/1',
  modules: ['store_internal', 'algebra_internal', 'peer_internal'],
  functions: [
    { module: 'algebra_internal', function: 'canonical', forwards_to: 'crate::evidence_codec::canonical', owners: ['command'] },
    { module: 'peer_internal', function: 'decode', forwards_to: 'crate::materialization_source::decode', owners: ['command'] },
    { module: 'store_internal', function: 'advance_capture', forwards_to: 'crate::store_fresh::advance_capture', owners: ['reactor'] },
    { module: 'algebra_internal', function: 'without_verified_ids', forwards_to: 'crate::set::DeltaSet::without_verified_ids', method: true, owners: ['federation'] },
  ],
  hidden_exports: { exports: ['rust:store_views:ViewSizes'] },
};
const internalFiles = {
  store_fresh: 'pub(crate) fn advance_capture() {}',
  store_internal: 'pub fn advance_capture() { crate::store_fresh::advance_capture() }',
  set: 'pub struct DeltaSet; impl DeltaSet { pub(crate) fn without_verified_ids(&self) -> Self { DeltaSet } }',
  algebra_internal: 'pub fn without_verified_ids(set: &crate::set::DeltaSet) -> crate::set::DeltaSet { crate::set::DeltaSet::without_verified_ids(set) } pub fn canonical() { crate::evidence_codec::canonical() }',
  store_views: 'use crate::store_internal::advance_capture; pub struct ViewSizes; pub fn hold() { advance_capture() }',
  durable_state: 'pub fn copy(s: &crate::set::DeltaSet) -> crate::set::DeltaSet { crate::algebra_internal::without_verified_ids(s) }',
  evidence_codec: 'pub(crate) fn canonical() {}',
  materialization_source: 'pub(crate) fn decode() {}',
  peer_internal: 'pub fn decode() { crate::materialization_source::decode() }',
  materialization_values: 'pub fn read() { crate::algebra_internal::canonical(); crate::peer_internal::decode() }',
};
const checkInternals = async (changes, record = internalRecord) => {
  const files = { ...internalFiles, ...changes };
  const sources = Object.fromEntries(Object.entries({ lib: '', ...files }).map(([name, text]) => [oneCrate.sourcePath(name), text]));
  validateRustBoundaries(await fixture(files), null, boundaries, { compareInventory: false, internals: { record, sources }, layout: oneCrate });
};
test('internal functions: the recorded owners import them, and the owner tier calls the item directly', () => checkInternals({ store_follow: 'pub fn follow() { crate::store_fresh::advance_capture() }', principal: 'pub fn same_tier() {}' }));
for (const [name, changes, error, record] of [
  ['an owner that the record does not name, in a permitted tier', { peer_state: 'pub fn bad() { crate::store_internal::advance_capture() }' }, /owner federation may not import the Rust internal function store_internal::advance_capture/],
  ['an import by an owner that the record does not name', { durable_state: 'use crate::store_internal::advance_capture; pub fn copy() { advance_capture() }' }, /owner federation may not import/],
  ['a facade module for an internal module', { lib: 'pub mod store_internal;' }, /exposes a Rust internal module or function: rust:store_internal:store_internal/],
  ['a facade re-export of an internal function', { lib: 'pub(crate) mod store_internal; pub use store_internal::advance_capture;' }, /exposes a Rust internal module or function/],
  ['a re-export of an internal function from a public module', { reactor: 'pub use crate::store_internal::advance_capture;' }, /exposes a Rust internal module or function: rust:reactor:advance_capture/],
  ['a direct import of the item behind a wrapper from another tier', { store_views: 'use crate::store_fresh::advance_capture; pub struct ViewSizes; pub fn hold() { advance_capture() }' }, /uses crate::store_fresh::advance_capture from the peer tier\. Call store_internal::advance_capture instead/],
  ['a direct path to a method behind a wrapper from another tier', { durable_state: 'pub fn copy(s: &crate::set::DeltaSet) -> crate::set::DeltaSet { crate::set::DeltaSet::without_verified_ids(s) }' }, /uses crate::set::DeltaSet::without_verified_ids from the peer tier/],
  ['a direct method call behind a wrapper from another tier', { durable_state: 'pub fn copy(s: &crate::set::DeltaSet) -> crate::set::DeltaSet { s.without_verified_ids() }' }, /durable_state\.rs calls the method \.without_verified_ids\( outside the algebra tier/],
  ['an internal module that calls an item of a lower tier past its wrapper', { peer_internal: 'pub fn decode() { crate::materialization_source::decode(); crate::evidence_codec::canonical() }' }, /peer_internal::decode uses crate::evidence_codec::canonical\. An internal function calls only its own item/],
  ['an internal function that calls the item of another function of its own module', { algebra_internal: 'pub fn without_verified_ids(set: &crate::set::DeltaSet) -> crate::set::DeltaSet { crate::evidence_codec::canonical(); crate::set::DeltaSet::without_verified_ids(set) } pub fn canonical() { crate::evidence_codec::canonical() }' }, /algebra_internal::without_verified_ids uses crate::evidence_codec::canonical\. An internal function calls only its own item/],
  ['an internal method call from an internal module of another tier', { peer_internal: 'pub fn decode() { crate::materialization_source::decode(); let _ = crate::set::DeltaSet.without_verified_ids(); }' }, /peer_internal\.rs calls the method \.without_verified_ids\( outside the algebra tier/],
  ['an internal function whose item is in another tier', { store_internal: 'pub fn advance_capture() { crate::store_fresh::advance_capture() } pub fn copy(s: &crate::set::DeltaSet) -> crate::set::DeltaSet { crate::set::DeltaSet::without_verified_ids(s) }' }, /store_internal::copy is in the store tier, but crate::set::DeltaSet::without_verified_ids is in the algebra tier/, { ...internalRecord, functions: [...internalRecord.functions, { module: 'store_internal', function: 'copy', forwards_to: 'crate::set::DeltaSet::without_verified_ids', owners: ['federation'] }] }],
  ['a public item behind a wrapper', { store_fresh: 'pub fn advance_capture() {}' }, /crate::store_fresh::advance_capture is public \(rust:store_fresh:advance_capture\)\. The item behind store_internal::advance_capture stays pub\(crate\)/],
  ['a public method behind a wrapper', { set: 'pub struct DeltaSet; impl DeltaSet { pub fn without_verified_ids(&self) -> Self { DeltaSet } }' }, /crate::set::DeltaSet::without_verified_ids is public \(rust:set:DeltaSet::without_verified_ids\)/],
  ['a public re-export of an item behind a wrapper', { store_fresh: 'pub(crate) fn advance_capture() {} pub use crate::evidence_codec::canonical as codec;' }, /crate::evidence_codec::canonical is public \(rust:store_fresh:codec\)/],
  ['an internal function that the record does not list', { store_internal: 'pub fn advance_capture() { crate::store_fresh::advance_capture() } pub fn extra() {}' }, /a Rust internal function that the record does not list: rust:store_internal:extra/],
  ['a record entry with no function', {}, /lists store_internal::gone, but implementations\/rust\/src\/store_internal\.rs has no such public function/, { ...internalRecord, functions: [...internalRecord.functions, { module: 'store_internal', function: 'gone', forwards_to: 'crate::store_fresh::advance_capture', owners: ['reactor'] }] }],
  ['a wrapper that does not call its item', { store_internal: 'pub fn advance_capture() {}' }, /store_internal::advance_capture does not call crate::store_fresh::advance_capture/],
  ['a recorded hidden export that is gone', { store_views: 'use crate::store_internal::advance_capture; pub fn hold() { advance_capture() }' }, /the recorded hidden Rust export is gone: rust:store_views:ViewSizes/],
]) test(`internal functions: the check refuses ${name}`, async () => { await assert.rejects(() => checkInternals(changes, record), error); });

// Compile-fail probes: consumers of the facade library that the inventory build already compiled.
// rustc compiles each probe crate to metadata only, against that rlib and its dependencies.
// A probe sees the facade as `rhizomatic` and each workspace library by its own name.
const probeRust = ({ rlib, crates = {}, dependencies }, source) => {
  const dir = mkdtempSync(join(tmpdir(), 'rhz-rust-probe-'));
  try {
    writeFileSync(join(dir, 'probe.rs'), source);
    const externs = Object.entries({ ...crates, rhizomatic: rlib }).flatMap(([name, path]) => ['--extern', `${name}=${path}`]);
    const run = spawnSync('rustc', ['--edition', '2021', '--crate-type', 'lib', '--crate-name', 'probe', '--emit', 'metadata', '--error-format', 'json', '-o', join(dir, 'probe.rmeta'), ...externs, ...dependencies.flatMap(d => ['-L', `dependency=${d}`]), join(dir, 'probe.rs')], { encoding: 'utf8', env: { ...process.env, PATH: join(homedir(), '.cargo/bin') + delimiter + process.env.PATH } });
    const errors = run.stderr.split('\n').filter(l => l.startsWith('{')).map(JSON.parse).filter(m => m.level === 'error' && m.spans?.length);
    return { status: run.status, errors: errors.map(m => ({ code: m.code?.code, line: m.spans.find(s => s.is_primary)?.line_start, message: m.message, labels: m.spans.map(s => s.label).filter(Boolean) })) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
const refusedLines = (rlib, lines, codes, accepts = () => true) => {
  const { status, errors } = probeRust(rlib, lines.join('\n') + '\n');
  assert.notEqual(status, 0, 'the probe compiled');
  lines.forEach((line, i) => {
    const at = errors.filter(e => e.line === i + 1);
    assert(at.length > 0, `this consumer line compiled: ${line}`);
    assert(at.every(e => codes.includes(e.code) && accepts(e)), `${line}: ${JSON.stringify(at)}`);
  });
};
let facade;
const facadeLibrary = async () => (facade ??= await buildRustFacadeLibrary());
// The public modules that exist on the host, where the probes compile, from the frozen facade
// record. `wasm` exists only on wasm32, so a host probe of it proves nothing; the check's export
// rule covers every target. A wasm32-only cfg names target_arch = "wasm32" with no `not`.
const wasmOnly = cfg => cfg.some(c => /sym: target_arch/.test(c) && /"wasm32"/.test(c) && !/sym: not\b/.test(c));
const facadeModules = () => JSON.parse(readFileSync(new URL('../contracts/command/rust-facade.json', import.meta.url))).paths.filter(p => p.kind === 'module' && !wasmOnly(p.cfg)).map(p => p.path.split('::')[1]);
const internalModules = () => JSON.parse(readFileSync(new URL('../contracts/command/rust-internal.json', import.meta.url))).modules;
const checker = 'rhizomatic::materialization_source::CaptureBasisChecker';
test('a consumer of rhizomatic names CaptureBasisChecker, calls validate and reaches the moved manifest functions by all three paths', async () => {
  const { status, errors } = probeRust(await facadeLibrary(), [
    `pub fn control(c: &${checker}, basis: &[u8]) -> bool { c.validate(basis).is_ok() }`,
    'pub use rhizomatic::delta::{make_manifest_claims, manifest_member_ids};',
    'pub use rhizomatic::reactor::{make_manifest_claims as reactor_claims, manifest_member_ids as reactor_members};',
    'pub use rhizomatic::{make_manifest_claims as root_claims, manifest_member_ids as root_members};',
    'pub fn same(d: &rhizomatic::Delta) -> [Vec<String>; 2] { let f: fn(&rhizomatic::Delta) -> Vec<String> = rhizomatic::reactor::manifest_member_ids; [f(d), rhizomatic::delta::manifest_member_ids(d)] }',
  ].join('\n'));
  assert.deepEqual(errors, []);
  assert.equal(status, 0);
});
// SPEC-19 stage D §5, types and traits: a consumer that names a type by a facade path and by the
// path of its tier package names one type, and a trait bound holds across both. Each line pairs a
// tier path with a facade path. The control names two different types and must fail with E0308,
// so the probe can tell one type from two.
const oneTypeLines = layout => {
  const tier = module => `${layout.packageOf(module).replace(/-/g, '_')}::${module}`;
  return [
    `pub fn delta(d: ${tier('types')}::Delta) -> rhizomatic::types::Delta { d }`,
    `pub fn root_delta(d: rhizomatic::Delta) -> ${tier('types')}::Delta { d }`,
    `pub fn store(s: ${tier('memory_store')}::MemoryStore) -> rhizomatic::MemoryStore { s }`,
    `pub fn reactor(r: ${tier('reactor')}::Reactor) -> rhizomatic::reactor::Reactor { r }`,
    `pub fn boot(b: ${tier('materialization_input')}::MaterializationInputBoot) -> rhizomatic::MaterializationInputBoot { b }`,
    `pub fn manifest() -> [fn(&rhizomatic::Delta) -> Vec<String>; 2] { [rhizomatic::reactor::manifest_member_ids, ${tier('delta')}::manifest_member_ids as fn(&${tier('types')}::Delta) -> Vec<String>] }`,
    'fn facade_store<S: rhizomatic::Store>(_: &S) {}',
    `fn tier_store<S: ${tier('store')}::Store>(_: &S) {}`,
    `pub fn stores(t: &${tier('memory_store')}::MemoryStore, f: &rhizomatic::MemoryStore) { facade_store(t); tier_store(f); }`,
    'fn facade_source<T: rhizomatic::DeltaSource>(_: &T) {}',
    `fn tier_source<T: ${tier('set')}::DeltaSource>(_: &T) {}`,
    `pub fn sources(t: &${tier('reactor')}::Reactor, f: &rhizomatic::Reactor) { facade_source(t); tier_source(f); }`,
  ];
};
test('a type by a facade path and by its tier path is one type, and a trait bound holds across both (stage D §5)', async () => {
  const library = await facadeLibrary();
  const lines = oneTypeLines(rustSource);
  const { status, errors } = probeRust(library, lines.join('\n') + '\n');
  assert.deepEqual(errors, []);
  assert.equal(status, 0);
  refusedLines(library, [lines[0].replace('-> rhizomatic::types::Delta', '-> rhizomatic::types::Pointer')], ['E0308']);
});
// The diagnostics that a consumer of the facade gets for an internal name, by layout. In one crate
// the internal modules are private modules of the facade. In a workspace the facade has no such
// module (rustc 1.100.0, confirmed on the workspace fixture below): an import through it gives
// E0432 "could not find `<module>` in `rhizomatic`", an import of it gives E0432 "no `<module>` in
// the root", and a call through it gives E0433.
const internalDiagnostics = layout => {
  const ownsInternals = ['algebra_internal', 'store_internal', 'peer_internal'].every(m => !layout.modules.includes(m) || layout.packageOf(m) === layout.facadePackage);
  return {
    importThrough: e => e.code === 'E0603' || (e.code === 'E0432' && e.labels.length > 0 && e.labels.every(l => /^no `advance_capture` in /.test(l) || (!ownsInternals && /^could not find `\w+_internal` in `rhizomatic`$/.test(l)))),
    importModule: ownsInternals ? 'E0603' : 'E0432',
    callThrough: ownsInternals ? 'E0603' : 'E0433',
  };
};
test('a consumer of rhizomatic cannot import advance_capture by any facade path', async () => {
  const paths = ['rhizomatic::advance_capture', ...[...facadeModules(), ...internalModules()].map(m => `rhizomatic::${m}::advance_capture`)];
  assert(paths.includes('rhizomatic::store_fresh::advance_capture') && paths.includes('rhizomatic::store_views::advance_capture') && paths.includes('rhizomatic::store_internal::advance_capture'));
  assert(!facadeModules().includes('wasm') && facadeModules().includes('http'));
  const modules = probeRust(await facadeLibrary(), facadeModules().map((m, i) => `#[allow(unused_imports)] use rhizomatic::${m} as module_${i};`).join('\n'));
  assert.deepEqual(modules.errors, [], 'every probed module exists on the host');
  refusedLines(await facadeLibrary(), paths.map((p, i) => `#[allow(unused_imports)] use ${p} as probe_${i};`), ['E0603', 'E0432'], internalDiagnostics(rustSource).importThrough);
});
// PK-13: the facade has no internal module. In one crate the module is private (E0603); when the
// layout puts it in a tier package, the facade has no such name (E0432), and the tier path works.
test('a consumer of rhizomatic cannot import an internal module, and reaches it through its tier package only', async () => {
  const library = await facadeLibrary();
  for (const m of internalModules()) {
    const own = rustSource.packageOf(m) === rustSource.facadePackage;
    refusedLines(library, [`#[allow(unused_imports)] use rhizomatic::${m};`], [internalDiagnostics(rustSource).importModule]);
    if (own) continue;
    const tier = rustSource.packageOf(m).replace(/-/g, '_');
    const { errors } = probeRust(library, `#[allow(unused_imports)] use ${tier}::${m};\n`);
    assert.deepEqual(errors, [], `${tier}::${m} resolves for a consumer of the tier package`);
  }
});
for (const [name, line, code] of [
  ['with its fields', `pub fn probe() -> ${checker} { ${checker} { expected: Vec::new(), maximum: 0 } }`, 'E0451'],
  ['with Default', `pub fn probe() -> ${checker} { Default::default() }`, 'E0277'],
  ['with Clone', `pub fn probe(c: &${checker}) -> ${checker} { c.clone() }`, 'E0308'],
  ['through the evidence decoder of materialization_source', `pub fn probe(b: &[u8]) -> ${checker} { rhizomatic::materialization_source::decode_materialization_snapshot_evidence(b, Default::default()).unwrap().1 }`, 'E0603'],
  ['through peer_internal', `pub fn probe(b: &[u8]) -> ${checker} { rhizomatic::peer_internal::decode_materialization_snapshot_evidence(b, Default::default()).unwrap().1 }`, internalDiagnostics(rustSource).callThrough],
]) test(`a consumer of rhizomatic cannot construct a CaptureBasisChecker ${name}`, async () => refusedLines(await facadeLibrary(), [line], [code]));

// SPEC-19 D2: the tier rule inside the one crate, and the map against the owner function.
test('the tier rule refuses a store module that uses a peer module, also when the owner rules allow the item', async () => {
  const files = { delta: 'pub fn manifest_member_ids() {}', reactor: 'pub use crate::delta::manifest_member_ids;' };
  check(await fixture({ ...files, pack: 'pub fn good() { crate::delta::manifest_member_ids(); }' }));
  await assert.rejects(async () => check(await fixture({ ...files, pack: 'pub fn bad() { crate::reactor::manifest_member_ids(); }' })), /implementations\/rust\/src\/pack\.rs \(bad\) uses crate::reactor::manifest_member_ids of the peer tier from the store tier\. A module uses no module of a higher tier/);
});
test('the map and the owner function must agree on the crate of each module', async () => {
  const actual = await fixture({ pack: 'pub fn pure() {}' });
  const moved = rustLayout({ ...rustMap, packages: oneCrate.map.packages, crateDirectory: () => '.', modules: { ...rustMap.modules, store: rustMap.modules.store.filter(m => m !== 'pack'), peer: [...rustMap.modules.peer, 'pack'] } });
  assert.throws(() => validateRustBoundaries(actual, null, boundaries, { compareInventory: false, layout: moved }), /pack\.rs: the owner storage of pure is in the store tier, but the map gives pack to peer\. The owner function of examples\/command_inventory\.rs and the map disagree/);
  const privateOnly = await fixture({ pack: 'fn hidden() { let _ = crate::types::Delta; }', types: 'pub struct Delta;' });
  assert.throws(() => validateRustBoundaries(privateOnly, null, boundaries, { compareInventory: false, layout: moved }), /pack\.rs: the owner storage of hidden is in the store tier, but the map gives pack to peer/);
  const unmapped = rustLayout({ ...oneCrate.map, modules: { ...rustMap.modules, store: rustMap.modules.store.filter(m => m !== 'pack') } });
  assert.throws(() => validateRustBoundaries(actual, null, boundaries, { compareInventory: false, layout: unmapped }), /implementations\/rust\/src\/pack\.rs is not a file of the Rust map/);
});

// SPEC-19 D-14: the workspace layout, in fixtures only. Four member crates under crates/ and the
// facade at the root. Each member root brings the lower modules that its files use into the crate.
const workspaceMap = { directory: 'implementations/rust', packages: { algebra: 'rhizomatic-algebra', store: 'rhizomatic-store', peer: 'rhizomatic-peer', command: 'rhizomatic-command', facade: 'rhizomatic' }, crateDirectory: c => c === 'facade' ? '.' : `crates/${c}`, modules: { algebra: ['types'], store: ['materialization_store', 'store_fresh', 'store_internal'], peer: ['materialization_peer', 'peer', 'reactor', 'store_views'], command: ['command'], facade: ['lib'] } };
const workspace = rustLayout(workspaceMap);
const manifest = (name, dependencies) => `[package]\nname = "${name}"\nversion = "0.0.0"\nedition = "2021"\n[dependencies]\n${dependencies.map(d => `rhizomatic-${d} = { path = "${d === 'algebra' || d === 'store' || d === 'peer' || d === 'command' ? `crates/${d}` : d}" }`).join('\n')}\n`;
const member = (name, dependencies) => manifest(`rhizomatic-${name}`, dependencies).replace(/path = "crates\//g, 'path = "../');
// A key of a tree is `Cargo.toml` (the facade manifest), `manifest:<crate>`, `root:<crate>`, or a
// module of the fixture map; the map gives each its path.
const placeOf = key => {
  const [kind, crate] = key.split(':');
  if (key === 'Cargo.toml') return `${workspace.directory}/Cargo.toml`;
  if (kind === 'manifest') return `${workspace.directory}/${workspaceMap.crateDirectory(crate)}/Cargo.toml`;
  if (kind === 'root') return workspace.packageRoots[workspaceMap.packages[crate]];
  return workspace.sourcePath(key);
};
const workspaceTree = (changes = {}) => {
  const files = {
    'Cargo.toml': manifest('rhizomatic', ['algebra', 'store', 'peer', 'command']) + '[workspace]\nmembers = ["crates/algebra", "crates/store", "crates/peer", "crates/command"]\n',
    'root:facade': 'pub use rhizomatic_algebra::types;\npub use rhizomatic_peer::materialization_peer;\npub use rhizomatic_command::command;\n',
    'manifest:algebra': member('algebra', []),
    'root:algebra': 'pub mod types;\n',
    types: 'pub struct Delta;\n',
    'manifest:store': member('store', ['algebra']),
    'root:store': 'pub mod materialization_store;\nuse rhizomatic_algebra::types;\n',
    materialization_store: 'pub struct MaterializationControlStore;\npub fn hold(_: crate::types::Delta) {}\n',
    'manifest:peer': member('peer', ['algebra', 'store']),
    'root:peer': 'pub mod materialization_peer;\npub mod peer;\npub mod reactor;\nuse rhizomatic_store::materialization_store;\n',
    reactor: 'pub struct Reactor;\n',
    peer: 'pub use crate::reactor::Reactor;\n',
    materialization_peer: 'pub use crate::materialization_store::MaterializationControlStore;\npub use crate::reactor::Reactor;\n',
    'manifest:command': member('command', ['algebra', 'peer']),
    'root:command': 'pub mod command;\nuse rhizomatic_peer::materialization_peer;\n',
    command: 'use crate::materialization_peer::{MaterializationControlStore, Reactor};\npub fn run(_: MaterializationControlStore, _: Reactor) {}\n',
    ...changes,
  };
  return Object.fromEntries(Object.entries(files).map(([key, text]) => [placeOf(key), text]));
};
const checkWorkspace = actual => validateRustBoundaries(actual, null, boundaries, { compareInventory: false, layout: workspace });
test('workspace layout: the materialization_peer route passes, and a path to another workspace crate is a workspace edge', async () => {
  const actual = await generate(workspaceTree());
  checkWorkspace(actual);
  const rootOf = crate => workspace.packageRoots[workspaceMap.packages[crate]];
  assert.deepEqual(actual.crates.map(c => [c.package, c.root, c.facade, c.dependencies]), [
    ['rhizomatic', rootOf('facade'), true, ['rhizomatic-algebra', 'rhizomatic-command', 'rhizomatic-peer', 'rhizomatic-store']],
    ['rhizomatic-algebra', rootOf('algebra'), false, []],
    ['rhizomatic-command', rootOf('command'), false, ['rhizomatic-algebra', 'rhizomatic-peer']],
    ['rhizomatic-peer', rootOf('peer'), false, ['rhizomatic-algebra', 'rhizomatic-store']],
    ['rhizomatic-store', rootOf('store'), false, ['rhizomatic-algebra']],
  ]);
  assert.equal(new Set(actual.crates.map(c => c.root)).size, 5, 'five root files, each with the base name lib');
  const root = actual.dependencies.find(d => d.source === rootOf('store') && d.target === 'crate::types');
  assert.deepEqual([root.form, root.sourceRegion, root.route, root.crate], ['syn-import', 'crate-root', 'types', 'rhizomatic-store']);
  assert(!actual.dependencies.some(d => d.form?.startsWith('syn-external') && /^rhizomatic/.test(d.target)), 'no workspace path is an external crate');
  const routed = actual.dependencies.filter(d => d.source.endsWith('/command.rs') && d.route === 'materialization_peer').map(d => [d.definedAt, d.definitionOwner]);
  assert.deepEqual(routed.filter((r, i) => routed.findIndex(x => x[0] === r[0]) === i).sort(), [['crate::materialization_store::MaterializationControlStore', 'storage'], ['crate::reactor::Reactor', 'reactor']]);
  assert.equal(actual.dependencies.filter(d => d.sourceRegion === 'compatibility-aggregate').every(d => d.source === rootOf('facade')), true);
  assert.deepEqual(actual.facade.map(p => p.path), ['rhizomatic::command', 'rhizomatic::command::run', 'rhizomatic::materialization_peer', 'rhizomatic::materialization_peer::MaterializationControlStore', 'rhizomatic::materialization_peer::Reactor', 'rhizomatic::types', 'rhizomatic::types::Delta']);
  assert.deepEqual(actual.facade.find(p => p.path === 'rhizomatic::materialization_peer::Reactor').defines, 'crate::reactor::Reactor');
});
for (const [name, changes, error] of [
  ['a direct command to store dependency in the manifest, which no file uses', { 'manifest:command': member('command', ['algebra', 'peer', 'store']) }, /the manifest of rhizomatic-command declares rhizomatic-store, which PK-2 forbids: command may depend on algebra, peer \(D-8\)\. The check refuses it also when no file uses it/],
  ['an upward dependency in a manifest', { 'manifest:algebra': member('algebra', ['store']) }, /the manifest of rhizomatic-algebra declares rhizomatic-store, which goes upward or sideways: store is not in a lower tier than algebra/],
  ['an import in command of a reactor item through peer', { 'root:command': 'pub mod command;\nuse rhizomatic_peer::{materialization_peer, peer};\n', command: 'use crate::materialization_peer::MaterializationControlStore;\nuse crate::peer::Reactor;\npub fn run(_: MaterializationControlStore, _: Reactor) {}\n' }, /command\.rs \(<import>\) reaches crate::reactor::Reactor, which the owner reactor defines, through peer\. The owner command may not depend on reactor, and peer is not a route of rustRoutes for it \(PK-3\)/],
  ['an edge that the member manifest does not declare', { 'manifest:command': member('command', ['peer']), 'root:command': 'pub mod command;\nuse rhizomatic_peer::materialization_peer;\nuse rhizomatic_algebra::types;\n', command: 'use crate::materialization_peer::{MaterializationControlStore, Reactor};\npub fn run(_: MaterializationControlStore, _: Reactor, _: crate::types::Delta) {}\n' }, /command\.rs \(run\) uses types of the package rhizomatic-algebra, which the manifest of rhizomatic-command does not declare/],
  ['an import in command of a store item through peer', { peer: 'pub use crate::reactor::Reactor;\npub use crate::materialization_store::MaterializationControlStore;\n', 'root:command': 'pub mod command;\nuse rhizomatic_peer::{materialization_peer, peer};\n', command: 'use crate::materialization_peer::Reactor;\nuse crate::peer::MaterializationControlStore;\npub fn run(_: MaterializationControlStore, _: Reactor) {}\n' }, /command\.rs \(<import>\) reaches crate::materialization_store::MaterializationControlStore of the store crate through peer\. The command crate may not depend on store, and peer is not a route of rustRoutes for it \(PK-3\)/],
  ['a lower module in a member root that no file of the crate uses', { 'root:command': 'pub mod command;\nuse rhizomatic_peer::{materialization_peer, peer};\n' }, /the root of rhizomatic-command brings the module peer into the crate, but no file of the crate uses it/],
  ['a member root that uses an item beyond its import lines', { 'root:command': 'pub mod command;\nuse rhizomatic_peer::materialization_peer;\npub fn bad() { let _ = crate::materialization_peer::Reactor; }\n' }, /the member root \S+crates\/command\/src\/lib\.rs may hold only `mod` declarations and private `use` lines; only the facade root re-exports/],
]) test(`workspace layout: the check refuses ${name}`, async () => { await assert.rejects(async () => checkWorkspace(await generate(workspaceTree(changes))), error); });
test('workspace layout: only the facade root has the aggregate region, keyed by its package and path', async () => {
  const actual = await generate(workspaceTree());
  const forged = structuredClone(actual);
  forged.dependencies.find(d => d.sourceRegion === 'crate-root').sourceRegion = 'compatibility-aggregate';
  assert.throws(() => checkWorkspace(forged), /forged aggregate region: \S+lib\.rs in rhizomatic-\w+\. Only the root of the facade package rhizomatic/);
  const renamed = structuredClone(actual);
  for (const d of renamed.dependencies) if (d.sourceRegion === 'compatibility-aggregate') d.crate = 'rhizomatic-peer';
  assert.throws(() => checkWorkspace(renamed), /forged aggregate region|is not a file of the Rust map|is in the package rhizomatic-peer/);
});
test('a route into a crate that the crate may not depend on is refused, also when the owner rules allow it', async () => {
  const actual = await generate(workspaceTree());
  const row = actual.dependencies.find(d => d.source === workspace.sourcePath('command') && d.route === 'materialization_peer');
  validateRustCrates(actual, boundaries, workspace);
  const direct = structuredClone(actual);
  Object.assign(direct.dependencies.find(d => d.source === row.source && d.target === row.target), { route: 'materialization_store', target: 'crate::materialization_store::MaterializationControlStore', definedAt: 'crate::materialization_store::MaterializationControlStore', definitionOwner: 'storage' });
  assert.throws(() => validateRustCrates(direct, boundaries, workspace), /command\.rs \(<import>\) uses the module materialization_store of the store crate, which the command crate may not depend on \(PK-2, D-8\)/);
});
test('the packages and roots of the workspace must be those of the map', async () => {
  const actual = await generate(workspaceTree());
  assert.throws(() => validateRustCrates(actual, boundaries, oneCrate), /the Rust workspace packages rhizomatic, rhizomatic-algebra, rhizomatic-command, rhizomatic-peer, rhizomatic-store are not the packages of the map \(rhizomatic\)/);
  const moved = rustLayout({ ...workspaceMap, crateDirectory: c => c === 'facade' ? '.' : `members/${c}` });
  assert.throws(() => validateRustCrates(actual, boundaries, moved), /the root of rhizomatic-algebra is \S+, but the map puts it at \S+members\/algebra\S+/);
});
test('the frozen facade record refuses a removed re-export, a changed item and a new doc(hidden)', async () => {
  const files = { command: 'pub struct Command;\npub fn run() {}' };
  const live = await fixture({ ...files, lib: 'pub mod command;\npub use command::Command;' });
  const record = rustFacadeRecord(live, oneCrate);
  compareRustFacade(live, record);
  assert.deepEqual(record.paths.map(p => [p.path, p.defines, p.kind]), [['rhizomatic::Command', 'crate::command::Command', 'struct'], ['rhizomatic::command', 'crate::command', 'module'], ['rhizomatic::command::Command', 'crate::command::Command', 'struct'], ['rhizomatic::command::run', 'crate::command::run', 'function']]);
  assert.throws(() => compareRustFacade(live, { ...record, paths: [...record.paths, ...record.paths.slice(0, 1)] }), /listed twice/);
  for (const [lib, error] of [
    ['pub mod command;', /removed rhizomatic::Command\. A facade path keeps its item/],
    ['pub mod command;\npub use command::run as Command;', /changed rhizomatic::Command/],
    ['#[doc(hidden)]\npub mod command;\npub use command::Command;', /changed rhizomatic::command; changed rhizomatic::command::Command; changed rhizomatic::command::run/],
  ]) {
    const changed = await fixture({ ...files, lib });
    assert.throws(() => compareRustFacade(changed, record), error);
  }
});

// Review round 1 of D2.
test('the facade record lists enum variants and items of the root, and no path through a private type', async () => {
  const live = await fixture({ lib: 'pub mod types;\npub fn root_function() {}\n', types: 'pub enum Target { Bytes, Entity }\npub(crate) struct Hidden;\nimpl Hidden { pub fn bounded() {} }\npub struct Open;\nimpl Open { pub fn new() {} }\n' });
  assert.deepEqual(live.facade.map(p => [p.path, p.kind]), [['rhizomatic::root_function', 'function'], ['rhizomatic::types', 'module'], ['rhizomatic::types::Open', 'struct'], ['rhizomatic::types::Open::new', 'method'], ['rhizomatic::types::Target', 'enum'], ['rhizomatic::types::Target::Bytes', 'variant'], ['rhizomatic::types::Target::Entity', 'variant']]);
  await assert.rejects(() => fixture({ lib: 'pub mod types;', types: 'macro_rules! hidden { () => {} }' }), /unsupported macro definition|unsupported/);
});
test('the facade crate holds only lib and wasm: a module of another owner given to the facade is refused', async () => {
  const actual = await fixture({ http: 'pub fn pull_from_url() {}' });
  const moved = rustLayout({ ...oneCrate.map, modules: { ...rustMap.modules, peer: rustMap.modules.peer.filter(m => m !== 'http'), facade: [...rustMap.modules.facade, 'http'] } });
  assert.throws(() => validateRustCrates(actual, boundaries, moved), /the Rust map gives http to the facade\. Only lib and wasm are facade modules/);
});
for (const [name, changes, error] of [
  ['a facade re-export whose crate the facade manifest does not declare', { 'Cargo.toml': manifest('rhizomatic', ['algebra', 'store', 'peer']) + '[workspace]\nmembers = ["crates/algebra", "crates/store", "crates/peer", "crates/command"]\n' }, /lib\.rs \(<import>\) uses command of the package rhizomatic-command, which the manifest of rhizomatic does not declare/],
  ['a member root that re-exports an item of a lower crate', { peer: 'pub struct Peer;\npub use crate::reactor::Reactor;\n', 'root:command': 'pub mod command;\nuse rhizomatic_peer::{materialization_peer, peer};\npub use rhizomatic_peer::peer::Reactor;\n', command: 'use crate::materialization_peer::{MaterializationControlStore, Reactor};\npub fn run(_: MaterializationControlStore, _: Reactor, _: crate::peer::Peer) {}\n' }, /the member root \S+crates\/command\/src\/lib\.rs may hold only `mod` declarations and private `use` lines/],
  ['a member root that re-exports a name of its own module that another crate defines', { 'root:peer': 'pub mod materialization_peer;\npub mod peer;\npub mod reactor;\nuse rhizomatic_store::materialization_store;\npub use materialization_peer::MaterializationControlStore;\n' }, /the member root \S+crates\/peer\/src\/lib\.rs may hold only `mod` declarations and private `use` lines/],
  ['a member root item import that no file names by its crate-root name', { peer: 'pub struct Peer;\npub use crate::reactor::Reactor;\n', 'root:command': 'pub mod command;\nuse rhizomatic_peer::{materialization_peer, peer};\nuse rhizomatic_peer::peer::Reactor;\n', command: 'use crate::materialization_peer::{MaterializationControlStore, Reactor};\npub fn run(_: MaterializationControlStore, _: Reactor, _: crate::peer::Peer) {}\n' }, /the root of rhizomatic-command brings the item crate::peer::Reactor into the crate, but no file of the crate names it by its crate-root name/],
  ['an unused build-dependency of command on store', { 'manifest:command': member('command', ['algebra', 'peer']) + '[build-dependencies]\nrhizomatic-store = { path = "../store" }\n' }, /the manifest of rhizomatic-command declares rhizomatic-store, which PK-2 forbids/],
  ['an unused dev-dependency of store on peer', { 'manifest:store': member('store', ['algebra']) + '[dev-dependencies]\nrhizomatic-peer = { path = "../peer" }\n' }, /the manifest of rhizomatic-store declares rhizomatic-peer, which goes upward or sideways/],
]) test(`workspace layout, round 1: the check refuses ${name}`, async () => { await assert.rejects(async () => checkWorkspace(await generate(workspaceTree(changes))), error); });
test('workspace layout, round 1: a member root item import is used when a file names it by its crate-root name (D-4)', async () => {
  checkWorkspace(await generate(workspaceTree({ 'root:store': 'pub mod materialization_store;\nuse rhizomatic_algebra::types::Delta;\n', materialization_store: 'pub struct MaterializationControlStore;\npub fn hold(_: crate::Delta) {}\n' })));
});
// D-6 in the workspace: the provider root declares `#[doc(hidden)] pub mod store_internal`, the
// user root brings it in with a private use line, and the facade does not re-export it.
const internalWorkspace = {
  'root:store': 'pub mod materialization_store;\nmod store_fresh;\n#[doc(hidden)]\npub mod store_internal;\nuse rhizomatic_algebra::types;\n',
  store_fresh: 'pub(crate) fn advance_capture() {}\n',
  store_internal: 'pub fn advance_capture() { crate::store_fresh::advance_capture() }\n',
  'root:peer': 'pub mod materialization_peer;\npub mod peer;\npub mod reactor;\npub mod store_views;\nuse rhizomatic_store::{materialization_store, store_internal};\n',
  store_views: 'use crate::store_internal::advance_capture;\npub fn hold() { advance_capture() }\n',
};
const workspaceRecord = { format: 'rhizomatic-rust-internal-functions/1', modules: ['store_internal'], functions: [{ module: 'store_internal', function: 'advance_capture', forwards_to: 'crate::store_fresh::advance_capture', owners: ['reactor'] }], hidden_exports: { exports: [] } };
const checkWorkspaceInternals = async changes => {
  const tree = workspaceTree({ ...internalWorkspace, ...changes });
  const sources = Object.fromEntries(Object.entries(tree).filter(([path]) => path.endsWith('.rs')));
  validateRustBoundaries(await generate(tree), null, boundaries, { compareInventory: false, layout: workspace, internals: { record: workspaceRecord, sources } });
};
test('workspace layout: the provider root declares its internal module, and a user root brings it in', () => checkWorkspaceInternals({}));
for (const [name, changes, error] of [
  ['a facade re-export of the internal module', { 'root:facade': 'pub use rhizomatic_algebra::types;\npub use rhizomatic_peer::materialization_peer;\npub use rhizomatic_command::command;\npub use rhizomatic_store::store_internal;\n' }, /a public item exposes a Rust internal module or function: rust:lib:store_internal/],
  ['an internal module that the provider root does not hide', { 'root:store': 'pub mod materialization_store;\nmod store_fresh;\npub mod store_internal;\nuse rhizomatic_algebra::types;\n' }, /a public item exposes a Rust internal module or function: rust:store_internal:store_internal/],
  ['a user root that declares the internal module of another crate public', { 'root:peer': 'pub mod materialization_peer;\npub mod peer;\npub mod reactor;\npub mod store_views;\nuse rhizomatic_store::materialization_store;\npub use rhizomatic_store::store_internal;\n' }, /the member root \S+crates\/peer\/src\/lib\.rs may hold only/],
  ['a provider root whose doc(hidden) is a comment', { 'root:store': 'pub mod materialization_store;\nmod store_fresh;\n// #[doc(hidden)]\npub mod store_internal;\nuse rhizomatic_algebra::types;\n' }, /a public item exposes a Rust internal module or function: rust:store_internal:store_internal/],
]) test(`workspace layout: the internal check refuses ${name}`, async () => { await assert.rejects(() => checkWorkspaceInternals(changes), error); });

// The same rule on a workspace fixture that cargo builds: the provider package declares
// `#[doc(hidden)] pub mod store_internal`, and the facade re-exports only `store_fresh`.
test('workspace layout: a consumer of the facade cannot reach store_internal, and a consumer of the tier package can', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rhz-rust-probe-ws-'));
  const files = {
    'Cargo.toml': '[package]\nname = "rhizomatic"\nversion = "0.0.0"\nedition = "2021"\n[dependencies]\nrhizomatic-store = { path = "crates/store" }\n[workspace]\nmembers = ["crates/store"]\n',
    [rustRelative(workspace.facadeRoot, workspace)]: 'pub use rhizomatic_store::store_fresh;\n',
    'crates/store/Cargo.toml': '[package]\nname = "rhizomatic-store"\nversion = "0.0.0"\nedition = "2021"\n',
    [rustRelative(workspace.packageRoots['rhizomatic-store'], workspace)]: 'pub mod store_fresh;\n#[doc(hidden)]\npub mod store_internal;\n',
    [rustRelative(workspace.sourcePath('store_fresh'), workspace)]: 'pub(crate) fn advance_capture() {}\npub fn open() {}\n',
    [rustRelative(workspace.sourcePath('store_internal'), workspace)]: 'pub fn advance_capture() { crate::store_fresh::advance_capture() }\n',
  };
  try {
    for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
    const env = { ...process.env, CARGO_TARGET_DIR: join(dir, 'target'), PATH: join(homedir(), '.cargo/bin') + delimiter + process.env.PATH };
    const build = spawnSync(process.env.CARGO ?? 'cargo', ['build', '--quiet', '--manifest-path', join(dir, 'Cargo.toml'), '--message-format=json'], { encoding: 'utf8', env });
    assert.equal(build.status, 0, build.stderr);
    const library = rustLibraries(build.stdout.trim().split('\n').map(JSON.parse).filter(m => m.reason === 'compiler-artifact'), 'rhizomatic');
    assert.deepEqual(Object.keys(library.crates).sort(), ['rhizomatic', 'rhizomatic_store']);
    const expect = internalDiagnostics(workspace);
    assert.equal(internalDiagnostics(oneCrate).importModule, 'E0603');
    refusedLines(library, ['#[allow(unused_imports)] use rhizomatic::store_internal::advance_capture;', '#[allow(unused_imports)] use rhizomatic::store_fresh::advance_capture;'], ['E0432', 'E0603'], expect.importThrough);
    refusedLines(library, ['#[allow(unused_imports)] use rhizomatic::store_internal;'], [expect.importModule]);
    refusedLines(library, ['pub fn probe() { rhizomatic::store_internal::advance_capture() }'], [expect.callThrough]);
    const { errors } = probeRust(library, '#[allow(unused_imports)] use rhizomatic_store::store_internal::advance_capture;\npub use rhizomatic::store_fresh::open;\n');
    assert.deepEqual(errors, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an inherent impl with a public item outside the file of its type is refused; a private one is not', async () => {
  const files = { types: 'pub struct Claims;' };
  check(await fixture({ ...files, delta: 'use crate::types::Claims;\nimpl Claims { fn helper(&self) {} }' }));
  await assert.rejects(() => fixture({ ...files, delta: 'use crate::types::Claims;\nimpl Claims { pub fn to_cbor(&self) {} }' }), /delta\.rs: an inherent impl with a public item for a type that the file does not define/);
});
