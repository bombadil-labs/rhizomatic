#!/usr/bin/env node
// Source-level enforcement, not compiler trait resolution or a transitive purity proof.
import { readFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, basename, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { processOutput } from './command-tower-process.mjs';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const assert = (ok, message) => { if (!ok) throw Error(message); };
const stable = value => JSON.stringify(Array.isArray(value) ? value.map(v => JSON.parse(stable(v))) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, JSON.parse(stable(value[k]))])) : value);
const under = (path, prefix) => path === prefix || path.startsWith(prefix + '::');
const sourceName = d => basename(d.source, '.rs');
const location = d => `${sourceName(d)}::${d.symbol}`;
const fileHosts = new Set(['durable_state::write_durable_peer_state', 'durable_state::read_durable_peer_state', 'peer_state::write_peer_state', 'peer_state::read_peer_state', 'single_peer::FileDurablePeerStore', 'single_peer::FileDurablePeerStore::new', 'single_peer::FileDurablePeerStore::read_image', 'single_peer::FileDurablePeerStore::compare_and_set']);
const httpHosts = new Set(['http::serve_peer', 'http::ServerHandle', 'http::ServerHandle::drop', 'http::pull_from_url']);
const host = d => fileHosts.has(location(d)) || httpHosts.has(location(d)) || location(d) === 'signed_loose_admission::admit_signed_loose_ordinary_transfer';
const pureStd = ['std::primitive', 'std::collections', 'std::cmp', 'std::fmt', 'std::error', 'std::iter', 'std::mem', 'std::slice', 'std::str', 'std::option', 'std::result', 'std::convert', 'std::borrow', 'std::marker', 'std::ops', 'std::num', 'std::boxed', 'std::vec', 'std::string', 'std::clone', 'std::default', 'std::sync::Arc', 'std::io::ErrorKind'];
const crypto = { blake3: ['hash'], curve25519_dalek: ['sign'], ed25519_dalek: ['sign'], sha2: ['sign'] };
function externalAllowed(d) {
  const path = d.target, module = sourceName(d), external = path.split('::')[0];
  if (external === 'std' || external === 'core' || external === 'alloc') {
    const normalized = path.replace(/^(core|alloc)::/, 'std::');
    if (pureStd.some(p => under(normalized, p))) return true;
    // Private cfg(test) invocation-local visitation storage, not an ambient source/control capability.
    if (module === 'evaluation_budget' && ['std::rc::Rc', 'std::cell::RefCell'].some(p => under(normalized, p))) return true;
    // The conformance runner's log of the calls one freshness check makes (vectors/store README §9.3): runner-local, not an ambient source/control capability.
    if (module === 'store_conformance' && ['std::rc::Rc', 'std::cell::RefCell'].some(p => under(normalized, p))) return true;
    if (['std::path::Path', 'std::path::Path::new', 'std::path::PathBuf', 'std::path::PathBuf::from'].includes(normalized)) return true;
    if (fileHosts.has(location(d)) && ['std::fs', 'std::io::Write'].some(p => under(normalized, p))) return true;
    if (httpHosts.has(location(d)) && ['std::thread', 'std::sync::Mutex'].some(p => under(normalized, p))) return true;
    if (module === 'http' && d.symbol === '<import>' && path === 'std::sync::Mutex') return true;
    // The memory store's handles share one in-process state behind one lock. No clock, file or thread.
    if (module === 'memory_store' && under(normalized, 'std::sync::Mutex')) return true;
    return module === 'wasm' && d.symbol === 'rhz_call' && path === 'std::ptr::copy_nonoverlapping';
  }
  if (external === 'hex') return ['hex::encode', 'hex::decode'].includes(path);
  if (external === 'serde_json') return ['serde_json::Value', 'serde_json::Map', 'serde_json::Number', 'serde_json::Error'].some(p => under(path, p)) || ['serde_json::json', 'serde_json::from_str', 'serde_json::from_slice', 'serde_json::to_string', 'serde_json::to_vec', 'serde_json::to_value', 'serde_json::from_value'].includes(path);
  if (crypto[external]?.includes(module)) return true;
  if (external === 'tempfile') return fileHosts.has(location(d));
  if (external === 'tiny_http') return ['http::serve_peer', 'http::ServerHandle'].includes(location(d));
  if (external === 'ureq') return location(d) === 'http::pull_from_url';
  return false;
}
function hostTarget(path) {
  const parts = path.replace(/^crate::/, '').split('::');
  const key = parts.slice(0, 2).join('::');
  return key === 'signed_loose_admission::admit_signed_loose_ordinary_transfer' || key === 'single_peer::FileDurablePeerStore' || fileHosts.has(key) || httpHosts.has(key);
}
// The internal functions of SPEC-19 PK-13 (contracts/command/rust-internal.json): who may import
// each one, that no public item exposes one, and that no other tier reaches the item behind one.
const sourceOf = module => `implementations/rust/src/${module}.rs`;
export function validateRustInternals(actual, record, boundaries, sources) {
  assert(record?.format === 'rhizomatic-rust-internal-functions/1' && Array.isArray(record.modules) && record.modules.length > 0 && Array.isArray(record.functions) && Array.isArray(record.hidden_exports?.exports), 'invalid Rust internal record');
  assert(sources && typeof sources === 'object', 'the Rust internal check needs the production source text');
  const cards = new Map(boundaries.cards.map(c => [c.id, c]));
  const packageOf = owner => cards.get(owner)?.package;
  const modules = new Set(record.modules), entries = new Map(), tier = new Map();
  for (const e of record.functions) {
    assert(modules.has(e.module) && typeof e.function === 'string' && /^crate::\w+(::\w+)+$/.test(e.forwards_to ?? '') && Array.isArray(e.owners) && e.owners.length > 0 && e.owners.every(o => cards.has(o)) && (e.method === undefined || e.method === true), `invalid Rust internal record entry: ${e.module}::${e.function}`);
    assert(!entries.has(`${e.module}::${e.function}`), `duplicate Rust internal record entry: ${e.module}::${e.function}`);
    entries.set(`${e.module}::${e.function}`, e);
  }
  const inModule = (path, module) => under(path ?? '', `crate::${module}`);
  for (const x of actual.exports) {
    const exposed = (x.definition === 'module' && modules.has(x.symbol)) || (x.definition === 'reexport' && record.modules.some(m => inModule(x.target, m)));
    assert(!exposed, `a public item exposes a Rust internal module or function: ${x.id} (${x.source})`);
    const module = sourceName(x);
    if (x.source !== sourceOf(module) || !modules.has(module)) continue;
    assert(x.definition === 'function' && entries.has(`${module}::${x.symbol}`), `a Rust internal function that the record does not list: ${x.id}. Add it to contracts/command/rust-internal.json with its owners, or remove it.`);
  }
  for (const [name, e] of entries) {
    assert(actual.exports.some(x => x.source === sourceOf(e.module) && x.symbol === e.function && x.definition === 'function'), `the Rust internal record lists ${name}, but ${sourceOf(e.module)} has no such public function`);
    const forward = actual.dependencies.find(d => d.source === sourceOf(e.module) && d.symbol === e.function && (d.resolvedTarget ?? d.target) === e.forwards_to);
    assert(forward && packageOf(forward.targetOwner), `the Rust internal function ${name} does not call ${e.forwards_to}`);
    tier.set(e, packageOf(forward.targetOwner));
    assert(packageOf(forward.owner) === tier.get(e), `the Rust internal function ${name} is in the ${packageOf(forward.owner)} tier, but ${e.forwards_to} is in the ${tier.get(e)} tier`);
    const item = e.forwards_to.replace(/^crate::(\w+)::/, 'rust:$1:');
    const published = actual.exports.find(x => x.id === item || (x.definition === 'reexport' && under(x.target ?? '', e.forwards_to)));
    assert(!published, `${e.forwards_to} is public (${published?.id}). The item behind ${name} stays pub(crate) or narrower.`);
  }
  for (const id of record.hidden_exports.exports) assert(actual.exports.some(x => x.id === id), `the recorded hidden Rust export is gone: ${id}`);
  for (const d of actual.dependencies) {
    const target = d.resolvedTarget ?? d.target;
    if (!target?.startsWith('crate::')) continue;
    const module = record.modules.find(m => inModule(target, m));
    if (module && d.source !== sourceOf(module)) {
      const fn = target.split('::')[2];
      assert(fn, `${location(d)} imports the Rust internal module ${module}. Import each function by name.`);
      const e = entries.get(`${module}::${fn}`);
      assert(e, `${location(d)} names ${target}, which the Rust internal record does not list`);
      assert(e.owners.includes(d.owner), `the owner ${d.owner} may not import the Rust internal function ${module}::${fn} (${location(d)}). contracts/command/rust-internal.json allows ${e.owners.join(', ')}.`);
    }
    for (const e of entries.values()) {
      if (!under(target, e.forwards_to)) continue;
      if (modules.has(sourceName(d))) assert(sourceName(d) === e.module && d.symbol === e.function, `${location(d)} uses ${e.forwards_to}. An internal function calls only its own item; call ${e.module}::${e.function} instead.`);
      assert(packageOf(d.owner) === tier.get(e), `${location(d)} uses ${e.forwards_to} from the ${packageOf(d.owner)} tier. Call ${e.module}::${e.function} instead.`);
    }
  }
  // The inventory has no row for a method call, so the source text is read for it.
  for (const e of entries.values()) {
    if (!e.method) continue;
    const name = e.forwards_to.split('::').at(-1), call = new RegExp(`\\.\\s*${name}\\b`);
    for (const [source, text] of Object.entries(sources)) {
      if (!call.test(text)) continue;
      const owners = new Set(actual.dependencies.filter(d => d.source === source).map(d => d.owner));
      assert(owners.size > 0 && [...owners].every(o => packageOf(o) === tier.get(e)), `${source} calls the method .${name}( outside the ${tier.get(e)} tier. Call ${e.module}::${e.function} instead.`);
    }
  }
}
export function validateRustBoundaries(actual, inventory, boundaries, { compareInventory = true, api = [], internals } = {}) {
  assert(actual?.format === 'rhizomatic-semantic-api-inventory/1' && actual.witness === 'rust', 'invalid live Rust inventory');
  if (internals) validateRustInternals(actual, internals.record, boundaries, internals.sources);
  const cards = new Map(boundaries.cards.map(c => [c.id, c]));
  assert(cards.size === boundaries.cards.length, 'duplicate boundary card');
  for (const c of cards.values()) assert(Array.isArray(c.allowed_dependencies) && c.allowed_dependencies.every(id => cards.has(id)), `invalid dependencies: ${c.id}`);
  for (const e of actual.exports) assert(cards.has(e.owner), `unclassified Rust export owner: ${e.id}`);
  const edges = new Map([...cards.keys()].map(id => [id, new Set()]));
  for (const d of actual.dependencies) {
    assert(cards.has(d.owner), `unknown Rust owner: ${d.source} ${d.owner}`);
    if (d.form === 'macro-region') { assert(d.status === 'parsed-known-macro-arguments', 'unparsed macro region'); continue; }
    assert(['syn-import', 'syn-resolved-path', 'syn-external-import', 'syn-external-path'].includes(d.form), `unknown Rust dependency form: ${d.form}`);
    assert(['semantic-owner', 'compatibility-aggregate', 'host-adapter'].includes(d.sourceRegion), `unknown Rust source region: ${d.sourceRegion}`);
    const module = sourceName(d);
    assert(d.sourceRegion !== 'compatibility-aggregate' || module === 'lib', 'forged aggregate region');
    assert(d.sourceRegion !== 'host-adapter' || module === 'wasm', 'forged host region');
    if (d.targetOwner) {
      assert(cards.has(d.targetOwner), `unknown Rust target owner: ${d.target}`);
      // The root exports bindings. Only its import/reexport rows may cross owners.
      const aggregate = module === 'lib' && d.form === 'syn-import';
      const wasm = module === 'wasm' && ['delta', 'syntax', 'schema', 'resolve', 'federation'].includes(d.targetOwner);
      assert(aggregate || wasm || d.owner === d.targetOwner || cards.get(d.owner).allowed_dependencies.includes(d.targetOwner), `forbidden Rust dependency: ${location(d)} ${d.owner} -> ${d.targetOwner} (${d.target})`);
      assert(aggregate || host(d) || !hostTarget(d.resolvedTarget ?? d.target), `semantic Rust code reaches host adapter: ${location(d)} -> ${d.target}`);
      if (!aggregate && !wasm && d.owner !== d.targetOwner) edges.get(d.owner).add(d.targetOwner);
    } else assert(externalAllowed(d), `undeclared Rust external/ambient capability: ${location(d)} -> ${d.target}`);
  }
  const visited = new Set(), active = new Set();
  function visit(id) { assert(!active.has(id), `Rust owner dependency cycle: ${id}`); if (visited.has(id)) return; active.add(id); for (const next of edges.get(id)) visit(next); active.delete(id); visited.add(id); }
  for (const id of cards.keys()) visit(id);
  if (!compareInventory) return;
  assert(inventory?.format === actual.format && inventory.witness === 'rust', 'invalid recorded Rust inventory');
  const contracts = new Map([...cards.keys()].map(owner => [`rhizomatic.${owner}/native-api/1`, [owner]]));
  for (const contract of api) {
    assert(typeof contract.id === 'string' && !contracts.has(contract.id) && Array.isArray(contract.owners) && contract.owners.length > 0 && contract.owners.every(owner => cards.has(owner)) && typeof contract.semantics === 'string' && contract.semantics.trim(), `invalid named Rust API contract: ${contract.id}`);
    contracts.set(contract.id, contract.owners);
  }
  const recorded = new Map(inventory.exports.map(e => [e.id, e]));
  assert(recorded.size === inventory.exports.length, 'duplicate Rust export classification');
  for (const e of actual.exports) {
    const known = recorded.get(e.id);
    assert(known, `unclassified public Rust export: ${e.id}${adoptHint}`);
    for (const key of ['id', 'source', 'symbol', 'owner', 'definition', 'target', 'cfg']) assert(stable(known[key] ?? null) === stable(e[key] ?? null), `stale Rust export ${e.id}: ${key}${adoptHint}`);
    assert(contracts.get(known.contract)?.includes(known.owner) && boundaries.export_classifications.includes(known.classification) && typeof known.semantics === 'string' && known.semantics.trim(), `invalid Rust export contract/classification: ${e.id}`);
    recorded.delete(e.id);
  }
  assert(recorded.size === 0, `removed Rust exports remain classified: ${[...recorded.keys()].join(', ')}${adoptHint}`);
  const canonicalRows = rows => rows.map(stable).sort();
  assert(stable(canonicalRows(inventory.dependencies)) === stable(canonicalRows(actual.dependencies)), `stale Rust dependency inventory${adoptHint}`);
}
// --adopt: rewrite the recorded inventory from the live one. Recorded rows keep their place. A row
// that matches no recorded row goes after the nearest earlier live row that does.
const adoptHint = '. Run node tools/check-rust-command-boundaries.mjs --adopt and review the diff.';
const exportShape = ['id', 'source', 'symbol', 'owner', 'definition', 'target', 'cfg'];
const handWritten = ['contract', 'classification', 'semantics'];
const sortedKeys = value => JSON.parse(stable(value));
const sameTarget = d => stable([d.source, d.symbol, d.form, d.rawTarget ?? d.target ?? null]);
function place(recorded, live, keys) {
  const match = new Map(), taken = new Set();
  for (const key of keys) {
    const pool = new Map();
    recorded.forEach((row, i) => { if (!taken.has(i)) pool.set(key(row), [...pool.get(key(row)) ?? [], i]); });
    live.forEach((row, j) => { if (match.has(j)) return; const i = pool.get(key(row))?.shift(); if (i !== undefined) { match.set(j, i); taken.add(i); } });
  }
  const after = new Map(), at = new Map();
  let last = -1;
  live.forEach((row, j) => { if (match.has(j)) { last = match.get(j); at.set(last, row); } else after.set(last, [...after.get(last) ?? [], row]); });
  const rows = [...(after.get(-1) ?? []).map(row => [undefined, row])];
  recorded.forEach((old, i) => { if (at.has(i)) rows.push([old, at.get(i)]); rows.push(...(after.get(i) ?? []).map(row => [undefined, row])); });
  return { rows, removed: recorded.filter((_, i) => !taken.has(i)) };
}
// An export keeps its hand-written contract, classification and semantics. When its owner or
// definition changed, those texts name the wrong thing, so the generator's texts replace them.
const oldText = old => `Old classification: ${old.classification}. Old semantics: ${old.semantics}`;
function adoptExport(old, live, notes) {
  if (!old) {
    notes.push(`added ${live.id}: its contract, classification and semantics are the generator's text. Write them by hand if they are not true.`);
    return live;
  }
  const changed = exportShape.filter(k => stable(old[k] ?? null) !== stable(live[k] ?? null));
  if (changed.includes('owner') || changed.includes('definition')) {
    notes.push(`regenerated ${live.id}: ${changed.join(', ')} changed. The generator's text replaced its contract, classification and semantics. Write them again if they were hand-written. ${oldText(old)}`);
    return live;
  }
  if (changed.length) notes.push(`kept the text of ${live.id}: ${changed.join(', ')} changed; check that its semantics are still true`);
  return { ...live, ...Object.fromEntries(handWritten.filter(k => k in old).map(k => [k, old[k]])) };
}
export function adoptRustInventory(recorded, actual) {
  const notes = [], count = (rows, removed) => ({ added: rows.filter(([old]) => !old).length, removed: removed.length, updated: rows.filter(([old, row]) => old && stable(old) !== stable(row)).length, kept: rows.filter(([old, row]) => old && stable(old) === stable(row)).length });
  const exports = place(recorded?.exports ?? [], actual.exports.map(sortedKeys), [e => e.id]);
  exports.rows = exports.rows.map(([old, row]) => [old, sortedKeys(adoptExport(old, row, notes))]);
  for (const old of exports.removed) notes.push(`removed ${old.id}: its hand-written contract, classification and semantics are lost unless you copy them to the row that replaces it. ${oldText(old)}`);
  const dependencies = place(recorded?.dependencies ?? [], actual.dependencies.map(sortedKeys), [stable, sameTarget]);
  const inventory = sortedKeys({ ...actual, exports: exports.rows.map(([, row]) => row), dependencies: dependencies.rows.map(([, row]) => row) });
  return { inventory, notes, summary: { exports: count(exports.rows, exports.removed), dependencies: count(dependencies.rows, dependencies.removed) } };
}
// Refuses a live source that the checker refuses, and an empty or malformed file, before it writes.
// A missing file is created.
// It never writes the hand-reviewed record of internal functions, and it refuses a live source
// that breaks that record.
export function adoptInventoryFile(path, actual, boundaries, { internals } = {}) {
  validateRustBoundaries(actual, null, boundaries, { compareInventory: false, internals });
  const name = path.startsWith(root) ? relative(root, path) : path;
  const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
  assert(before === null || before.trim(), `${name} is empty. Restore it from git, then run --adopt again.`);
  let recorded = null;
  try { recorded = before === null ? null : JSON.parse(before); } catch (error) { throw Error(`${name} is not valid JSON: ${error.message}. Restore it from git, then run --adopt again.`); }
  const { inventory, notes, summary } = adoptRustInventory(recorded, actual);
  const after = JSON.stringify(inventory, null, 2) + '\n';
  if (after !== before) writeFileSync(path, after);
  return [...notes, ...Object.entries(summary).map(([kind, c]) => `${kind}: ${c.added} added, ${c.removed} removed, ${c.updated} updated, ${c.kept} kept`), after === before ? 'The Rust inventory was already fresh. Nothing changed.' : `Wrote ${name}. Review the diff.`];
}
async function inventoryBuild(repository) {
  const rust = await processOutput('rustc', ['--version', '--verbose']);
  const target = /^host: (.+)$/m.exec(rust)?.[1];
  assert(target, 'rustc did not report host target');
  const output = await processOutput('cargo', ['build', '--locked', '--quiet', '--manifest-path', join(repository, 'implementations/rust/Cargo.toml'), '--target', target, '--example', 'command_inventory', '--message-format=json'], { cwd: repository, timeout: 600000 });
  return output.trim().split('\n').filter(Boolean).map(JSON.parse).filter(m => m.reason === 'compiler-artifact');
}
export async function buildRustInventoryGenerator(repository = root) {
  const artifacts = (await inventoryBuild(repository)).filter(m => m.target?.name === 'command_inventory' && m.target.kind?.includes('example') && m.executable);
  assert(artifacts.length === 1, 'Cargo must report one inventory executable');
  return artifacts[0].executable;
}
// The facade library of the same build and the directories of every library it links, for probes
// that compile a consumer against it.
export async function buildRustFacadeLibrary(repository = root) {
  const artifacts = await inventoryBuild(repository);
  const rlibs = m => m.filenames.filter(f => f.endsWith('.rlib'));
  const facade = artifacts.filter(m => m.target?.name === 'rhizomatic' && m.target.kind?.includes('rlib')).flatMap(rlibs);
  assert(facade.length === 1, 'Cargo must report one rhizomatic rlib');
  return { rlib: facade[0], dependencies: [...new Set(artifacts.flatMap(m => m.filenames).map(f => dirname(f)))].sort() };
}
export async function generateRustInventory(binary, repository = root) { return JSON.parse(await processOutput(binary, [repository], { cwd: repository })); }
export function readRustInternals(repository = root) {
  const dir = join(repository, 'implementations/rust/src');
  const sources = Object.fromEntries(readdirSync(dir).filter(n => n.endsWith('.rs')).sort().map(n => [`implementations/rust/src/${n}`, readFileSync(join(dir, n), 'utf8')]));
  return { record: read(join(repository, 'contracts/command/rust-internal.json')), sources };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const binary = await buildRustInventoryGenerator();
  const actual = await generateRustInventory(binary);
  const path = join(root, 'contracts/command/rust-exports.json');
  const boundaries = read(join(root, 'contracts/command/BOUNDARIES.json'));
  const internals = readRustInternals();
  if (process.argv.includes('--adopt')) for (const line of adoptInventoryFile(path, actual, boundaries, { internals })) console.log(line);
  validateRustBoundaries(actual, read(path), boundaries, { internals, api: existsSync(join(root, 'contracts/command/API.json')) ? read(join(root, 'contracts/command/API.json')).contracts : [] });
  console.log(`Rust boundaries: ${actual.exports.length} classified exports and ${actual.dependencies.length} AST dependency records checked against live source, and ${internals.record.functions.length} internal functions against contracts/command/rust-internal.json.`);
}
