import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { validateRustBoundaries, buildRustInventoryGenerator, generateRustInventory, buildRustFacadeLibrary } from './check-rust-command-boundaries.mjs';
const boundaries = JSON.parse(readFileSync(new URL('../contracts/command/BOUNDARIES.json', import.meta.url)));
let binary;
const fixture = async files => {
  binary ??= await buildRustInventoryGenerator();
  const root = mkdtempSync(join(tmpdir(), 'rhz-rust-boundary-'));
  mkdirSync(join(root, 'implementations/rust/src'), { recursive: true });
  writeFileSync(join(root, 'implementations/rust/Cargo.toml'), '[package]\nname="rhizomatic"\nversion="0.0.0"\nedition="2021"\n[dependencies]\nblake3="1"\n');
  writeFileSync(join(root, 'implementations/rust/src/lib.rs'), '');
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, 'implementations/rust/src', name + '.rs'), content);
  try { return await generateRustInventory(binary, root); } finally { rmSync(root, { recursive: true, force: true }); }
};
const check = actual => validateRustBoundaries(actual, null, boundaries, { compareInventory: false });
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
  validateRustBoundaries(actual, actual, boundaries);
  for (const mutate of [
    j => j.exports.pop(), j => j.exports.push(j.exports[0]),
    j => { j.exports[0].owner = 'command'; }, j => { j.exports[0].classification = 'unknown'; },
    j => { j.exports[0].contract = 'unknown'; }, j => { j.exports[0].semantics = ''; },
    j => j.exports.push({ ...j.exports[0], id: 'rust:delta:removed' }),
    j => j.dependencies.push({ form: 'stale' }),
  ]) { const changed = structuredClone(actual); mutate(changed); assert.throws(() => validateRustBoundaries(actual, changed, boundaries)); }
});

test('named API contracts must declare the actual semantic owner', async () => {
  const actual = await fixture({ delta: 'pub fn pure() {}' });
  const inventory = structuredClone(actual);
  inventory.exports[0].contract = 'rhizomatic.test/1';
  const api = [{ id: 'rhizomatic.test/1', owners: ['delta'], semantics: 'Explicit input canonicalization.' }];
  validateRustBoundaries(actual, inventory, boundaries, { api });
  assert.throws(() => validateRustBoundaries(actual, inventory, boundaries, { api: [{ ...api[0], owners: ['command'] }] }), /invalid Rust export/);
  assert.throws(() => validateRustBoundaries(actual, inventory, boundaries, { api: [...api, ...api] }), /invalid named/);
});

test('new public associated constants cannot pass an unchanged export inventory', async () => {
  const before = await fixture({ delta: 'pub struct Example; impl Example {}' });
  const after = await fixture({ delta: 'pub struct Example; impl Example { pub const CALLBACK: fn() = || {}; }' });
  assert(after.exports.some(e => e.symbol === 'Example::CALLBACK'));
  assert.throws(() => validateRustBoundaries(after, before, boundaries), /unclassified public Rust export/);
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
  const sources = Object.fromEntries(Object.entries({ lib: '', ...files }).map(([name, text]) => [`implementations/rust/src/${name}.rs`, text]));
  validateRustBoundaries(await fixture(files), null, boundaries, { compareInventory: false, internals: { record, sources } });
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
const probeRust = ({ rlib, dependencies }, source) => {
  const dir = mkdtempSync(join(tmpdir(), 'rhz-rust-probe-'));
  try {
    writeFileSync(join(dir, 'probe.rs'), source);
    const run = spawnSync('rustc', ['--edition', '2021', '--crate-type', 'lib', '--crate-name', 'probe', '--emit', 'metadata', '--error-format', 'json', '-o', join(dir, 'probe.rmeta'), '--extern', `rhizomatic=${rlib}`, ...dependencies.flatMap(d => ['-L', `dependency=${d}`]), join(dir, 'probe.rs')], { encoding: 'utf8', env: { ...process.env, PATH: join(homedir(), '.cargo/bin') + delimiter + process.env.PATH } });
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
// The public modules that exist on the host, where the probes compile. `wasm` exists only on
// wasm32, so a host probe of it proves nothing; the check's export rule covers every target.
const hostAbsent = /^#\[cfg\(target_arch = "wasm32"\)\]\n/;
const facadeModules = () => [...readFileSync(new URL('../implementations/rust/src/lib.rs', import.meta.url), 'utf8').matchAll(/^((?:#\[[^\n]*\]\n)*)pub mod (\w+);/gm)].filter(m => !m[1].split(/(?<=\n)/).some(a => hostAbsent.test(a))).map(m => m[2]);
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
test('a consumer of rhizomatic cannot import advance_capture by any facade path', async () => {
  const paths = ['rhizomatic::advance_capture', ...[...facadeModules(), ...internalModules()].map(m => `rhizomatic::${m}::advance_capture`)];
  assert(paths.includes('rhizomatic::store_fresh::advance_capture') && paths.includes('rhizomatic::store_views::advance_capture') && paths.includes('rhizomatic::store_internal::advance_capture'));
  assert(!facadeModules().includes('wasm') && facadeModules().includes('http'));
  const modules = probeRust(await facadeLibrary(), facadeModules().map((m, i) => `#[allow(unused_imports)] use rhizomatic::${m} as module_${i};`).join('\n'));
  assert.deepEqual(modules.errors, [], 'every probed module exists on the host');
  const absent = e => e.code === 'E0603' || (e.code === 'E0432' && e.labels.length > 0 && e.labels.every(l => /^no `advance_capture` in /.test(l)));
  refusedLines(await facadeLibrary(), paths.map((p, i) => `#[allow(unused_imports)] use ${p} as probe_${i};`), ['E0603', 'E0432'], absent);
});
test('a consumer of rhizomatic cannot import an internal module', async () => {
  refusedLines(await facadeLibrary(), internalModules().map(m => `#[allow(unused_imports)] use rhizomatic::${m};`), ['E0603']);
});
for (const [name, line, code] of [
  ['with its fields', `pub fn probe() -> ${checker} { ${checker} { expected: Vec::new(), maximum: 0 } }`, 'E0451'],
  ['with Default', `pub fn probe() -> ${checker} { Default::default() }`, 'E0277'],
  ['with Clone', `pub fn probe(c: &${checker}) -> ${checker} { c.clone() }`, 'E0308'],
  ['through the evidence decoder of materialization_source', `pub fn probe(b: &[u8]) -> ${checker} { rhizomatic::materialization_source::decode_materialization_snapshot_evidence(b, Default::default()).unwrap().1 }`, 'E0603'],
  ['through peer_internal', `pub fn probe(b: &[u8]) -> ${checker} { rhizomatic::peer_internal::decode_materialization_snapshot_evidence(b, Default::default()).unwrap().1 }`, 'E0603'],
]) test(`a consumer of rhizomatic cannot construct a CaptureBasisChecker ${name}`, async () => refusedLines(await facadeLibrary(), [line], [code]));
