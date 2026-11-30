#!/usr/bin/env node
// Source-level enforcement, not compiler trait resolution or a transitive purity proof.
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve, basename, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { processOutput } from './command-tower-process.mjs';
import { rustSource, rustTiers, rustCrateDependencies, rustRoutes } from './package-boundary-scan.mjs';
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
export function validateRustInternals(actual, record, boundaries, sources, layout = rustSource) {
  const sourceOf = module => layout.sourcePath(module);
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
  // D-6 in a workspace: the root of the provider package, not the facade, declares the internal
  // module as `#[doc(hidden)] pub mod`. Every other public module or re-export of it is refused.
  // The attribute is read from the lines directly above `pub mod <module>;`: a run of lines that
  // each start with `#[`. A comment line ends the run, so a commented-out attribute does not count.
  const hiddenDeclaration = (text, module) => {
    const lines = (text ?? '').split('\n').map(l => l.trim());
    const at = lines.indexOf(`pub mod ${module};`);
    if (at === -1 || lines.indexOf(`pub mod ${module};`, at + 1) !== -1) return false;
    for (let i = at - 1; i >= 0 && lines[i].startsWith('#['); i--) if (lines[i] === '#[doc(hidden)]') return true;
    return false;
  };
  const providerRoot = (x, module) => {
    const name = layout.packageOf(module), root = layout.packageRoots[name];
    return name !== layout.facadePackage && x.crate === name && x.source === root && hiddenDeclaration(sources[root], module);
  };
  for (const x of actual.exports) {
    const exposed = (x.definition === 'module' && modules.has(x.symbol) && !providerRoot(x, x.symbol)) || (x.definition === 'reexport' && record.modules.some(m => inModule(x.target, m)));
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
      // A member root brings the internal module of a lower crate into its crate (D-4); each
      // file still imports each function by name.
      if (!fn && d.sourceRegion === 'crate-root' && d.form === 'syn-import') continue;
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
// SPEC-19 D-13 and D-14: the crates of the live inventory against the Rust source map, the tier
// rule and the crate graph. A crate is a key of the map. A package holds one crate, or, in the
// one crate of D2, all of them. Each refusal names the row or the manifest that breaks the rule.
// The modules of the facade crate, pinned here and not read from the map: its root and the WASM
// adapter. Every other module has an owner whose card package is its crate.
const facadeModules = ['lib', 'wasm'];
export function validateRustCrates(actual, boundaries, layout = rustSource) {
  const cards = new Map(boundaries.cards.map(c => [c.id, c]));
  for (const module of layout.map.modules.facade ?? []) assert(facadeModules.includes(module), `the Rust map gives ${module} to the facade. Only ${facadeModules.join(' and ')} are facade modules; ${module} belongs to the crate of its owner`);
  assert(Array.isArray(actual.crates) && actual.crates.length > 0, 'the live Rust inventory has no crate table');
  const packages = [...new Set(Object.values(layout.map.packages))].sort();
  assert(stable(actual.crates.map(c => c.package).sort()) === stable(packages), `the Rust workspace packages ${actual.crates.map(c => c.package).join(', ')} are not the packages of the map (${packages.join(', ')})`);
  for (const c of actual.crates) {
    assert(c.root === layout.packageRoots[c.package], `the root of ${c.package} is ${c.root}, but the map puts it at ${layout.packageRoots[c.package]}`);
    assert(c.facade === (c.package === layout.facadePackage), `${c.package}: only ${layout.facadePackage}, the package at the workspace root, is the facade`);
  }
  // The crate of a package: its one crate, or the facade for the facade package.
  const crateOfPackage = name => {
    if (name === layout.facadePackage) return 'facade';
    const crates = layout.crates.filter(c => layout.map.packages[c] === name);
    assert(crates.length === 1, `the package ${name} holds ${crates.length} crates of the map`);
    return crates[0];
  };
  const declared = new Map(actual.crates.map(c => [c.package, new Set(c.dependencies)]));
  for (const c of actual.crates) {
    const from = crateOfPackage(c.package);
    for (const dependency of c.allDependencies ?? c.dependencies) {
      const to = crateOfPackage(dependency);
      assert(rustTiers[to] < rustTiers[from], `the manifest of ${c.package} declares ${dependency}, which goes upward or sideways: ${to} is not in a lower tier than ${from} (PK-2)`);
      assert(rustCrateDependencies[from].includes(to), `the manifest of ${c.package} declares ${dependency}, which PK-2 forbids: ${from} may depend on ${rustCrateDependencies[from].join(', ') || 'no crate'} (D-8). The check refuses it also when no file uses it, and for every kind of dependency`);
    }
  }
  const roots = new Map(Object.entries(layout.packageRoots).map(([name, path]) => [path, name]));
  // The module of a row's file. The row's file must be the map's file of that module.
  const moduleOf = row => {
    if (roots.get(row.source) === row.crate) return 'lib';
    const module = layout.moduleOfPath(row.source);
    assert(module, `${row.source} is not a file of the Rust map. Add its module to rustMap in tools/package-boundary-scan.mjs`);
    assert(row.crate === layout.packageOf(module), `${row.source} is in the package ${row.crate}, but the map gives ${module} to ${layout.packageOf(module)}`);
    return module;
  };
  const crateOfModule = module => module === 'lib' ? 'facade' : layout.crateOf(module);
  // The owner of each row of a module outside the facade is a card of the module's crate.
  const ownedRow = (row, module) => {
    const crate = crateOfModule(module);
    if (crate === 'facade') return;
    const card = cards.get(row.owner);
    assert(card?.package === crate, `${row.source}: the owner ${row.owner} of ${row.symbol ?? row.id} is in the ${card?.package} tier, but the map gives ${module} to ${crate}. The owner function of examples/command_inventory.rs and the map disagree`);
  };
  // The crate of a row's file: a root file belongs to the crate of its package.
  const crateOfRow = (row, module) => module === 'lib' ? crateOfPackage(row.crate) : crateOfModule(module);
  for (const x of actual.exports) {
    const module = moduleOf(x);
    if (x.definition !== 'reexport' && x.definition !== 'module') ownedRow(x, module);
  }
  for (const d of actual.dependencies) {
    const module = moduleOf(d);
    ownedRow(d, module);
    if (!d.targetOwner) continue;
    const from = crateOfRow(d, module), route = crateOfModule(d.route);
    const definedIn = crateOfModule(d.definedAt?.replace(/^crate::/, '').split('::')[0]);
    const at = `${d.source} (${d.symbol})`;
    assert(rustTiers[route] <= rustTiers[from], `${at} uses ${d.target} of the ${route} tier from the ${from} tier. A module uses no module of a higher tier`);
    const allowed = crate => crate === from || from === 'facade' || rustCrateDependencies[from].includes(crate);
    assert(allowed(route), `${at} uses the module ${d.route} of the ${route} crate, which the ${from} crate may not depend on (PK-2, D-8)`);
    if (definedIn !== from && from !== 'facade' && module !== 'lib') {
      const exception = rustRoutes[d.route]?.from.includes(from) && rustRoutes[d.route].defines.includes(d.definitionOwner);
      assert(exception || allowed(definedIn), `${at} reaches ${d.definedAt} of the ${definedIn} crate through ${d.route}. The ${from} crate may not depend on ${definedIn}, and ${d.route} is not a route of rustRoutes for it (PK-3)`);
      assert(exception || d.owner === d.definitionOwner || cards.get(d.owner)?.allowed_dependencies.includes(d.definitionOwner), `${at} reaches ${d.definedAt}, which the owner ${d.definitionOwner} defines, through ${d.route}. The owner ${d.owner} may not depend on ${d.definitionOwner}, and ${d.route} is not a route of rustRoutes for it (PK-3)`);
    }
    if (layout.map.packages[route] !== d.crate)
      assert(declared.get(d.crate)?.has(layout.map.packages[route]), `${at} uses ${d.route} of the package ${layout.map.packages[route]}, which the manifest of ${d.crate} does not declare`);
  }
  // A member root's `use` of a lower module is used when a file of the crate names that module.
  // Its `use` of a lower item is used when a file names the item by its crate-root name.
  for (const d of actual.dependencies) {
    if (d.sourceRegion !== 'crate-root' || d.form !== 'syn-import' || !d.route) continue;
    if (layout.map.packages[crateOfModule(d.route)] === d.crate) continue;
    const files = actual.dependencies.filter(r => r.crate === d.crate && r.sourceRegion !== 'crate-root' && r.route === d.route);
    if (d.target === `crate::${d.route}`)
      assert(files.some(r => under(r.rawTarget ?? '', d.target)), `the root of ${d.crate} brings the module ${d.route} into the crate, but no file of the crate uses it`);
    else
      assert(files.some(r => under(r.target, d.target) && !under(r.rawTarget ?? '', `crate::${d.route}`)), `the root of ${d.crate} brings the item ${d.target} into the crate, but no file of the crate names it by its crate-root name`);
  }
}
export function validateRustBoundaries(actual, inventory, boundaries, { compareInventory = true, api = [], internals, layout = rustSource } = {}) {
  assert(actual?.format === 'rhizomatic-semantic-api-inventory/1' && actual.witness === 'rust', 'invalid live Rust inventory');
  if (internals) validateRustInternals(actual, internals.record, boundaries, internals.sources, layout);
  const facadeRoot = d => d.source === layout.facadeRoot && d.crate === layout.facadePackage;
  const wasmSource = d => layout.modules.includes('wasm') && d.source === layout.sourcePath('wasm') && d.crate === layout.facadePackage;
  const cards = new Map(boundaries.cards.map(c => [c.id, c]));
  assert(cards.size === boundaries.cards.length, 'duplicate boundary card');
  for (const c of cards.values()) assert(Array.isArray(c.allowed_dependencies) && c.allowed_dependencies.every(id => cards.has(id)), `invalid dependencies: ${c.id}`);
  for (const e of actual.exports) assert(cards.has(e.owner), `unclassified Rust export owner: ${e.id}`);
  const edges = new Map([...cards.keys()].map(id => [id, new Set()]));
  for (const d of actual.dependencies) {
    assert(cards.has(d.owner), `unknown Rust owner: ${d.source} ${d.owner}`);
    if (d.form === 'macro-region') { assert(d.status === 'parsed-known-macro-arguments', 'unparsed macro region'); continue; }
    assert(['syn-import', 'syn-resolved-path', 'syn-external-import', 'syn-external-path'].includes(d.form), `unknown Rust dependency form: ${d.form}`);
    assert(['semantic-owner', 'compatibility-aggregate', 'host-adapter', 'crate-root'].includes(d.sourceRegion), `unknown Rust source region: ${d.sourceRegion}`);
    assert((d.sourceRegion === 'compatibility-aggregate') === facadeRoot(d), `forged aggregate region: ${d.source} in ${d.crate}. Only the root of the facade package ${layout.facadePackage} (${layout.facadeRoot}) has it`);
    assert(d.sourceRegion !== 'host-adapter' || wasmSource(d), 'forged host region');
    if (d.targetOwner) {
      assert(cards.has(d.targetOwner), `unknown Rust target owner: ${d.target}`);
      // The facade root exports bindings, and a member root brings lower modules into its crate.
      // Only their import rows may cross owners; a member root's import must serve a file.
      const aggregate = (facadeRoot(d) || d.sourceRegion === 'crate-root') && d.form === 'syn-import';
      const wasm = wasmSource(d) && ['delta', 'syntax', 'schema', 'resolve', 'federation'].includes(d.targetOwner);
      assert(aggregate || wasm || d.owner === d.targetOwner || cards.get(d.owner).allowed_dependencies.includes(d.targetOwner), `forbidden Rust dependency: ${location(d)} ${d.owner} -> ${d.targetOwner} (${d.target})`);
      assert(aggregate || host(d) || !hostTarget(d.resolvedTarget ?? d.target), `semantic Rust code reaches host adapter: ${location(d)} -> ${d.target}`);
      if (!aggregate && !wasm && d.owner !== d.targetOwner) edges.get(d.owner).add(d.targetOwner);
    } else assert(externalAllowed(d), `undeclared Rust external/ambient capability: ${location(d)} -> ${d.target}`);
  }
  const visited = new Set(), active = new Set();
  function visit(id) { assert(!active.has(id), `Rust owner dependency cycle: ${id}`); if (visited.has(id)) return; active.add(id); for (const next of edges.get(id)) visit(next); active.delete(id); visited.add(id); }
  for (const id of cards.keys()) visit(id);
  validateRustCrates(actual, boundaries, layout);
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
    for (const key of exportShape) assert(stable(known[key] ?? null) === stable(e[key] ?? null), `stale Rust export ${e.id}: ${key}${adoptHint}`);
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
const exportShape = ['id', 'source', 'crate', 'symbol', 'owner', 'definition', 'target', 'cfg'];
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
  const { crates, facade, ...recordable } = actual;
  const inventory = sortedKeys({ ...recordable, exports: exports.rows.map(([, row]) => row), dependencies: dependencies.rows.map(([, row]) => row) });
  return { inventory, notes, summary: { exports: count(exports.rows, exports.removed), dependencies: count(dependencies.rows, dependencies.removed) } };
}
// Refuses a live source that the checker refuses, and an empty or malformed file, before it writes.
// A missing file is created.
// It never writes the hand-reviewed record of internal functions, and it refuses a live source
// that breaks that record.
export function adoptInventoryFile(path, actual, boundaries, { internals, layout } = {}) {
  validateRustBoundaries(actual, null, boundaries, { compareInventory: false, internals, layout });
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
  return rustLibraries(artifacts, rustSource.facadePackage);
}
// The rlib of the facade, the rlib of each workspace package by library name, and the directories
// of every library that the build made.
export function rustLibraries(artifacts, facadePackage) {
  const rlibs = m => m.filenames.filter(f => f.endsWith('.rlib'));
  const name = facadePackage.replace(/-/g, '_');
  const facade = artifacts.filter(m => m.target?.name === name && m.target.kind?.some(k => k === 'rlib' || k === 'lib')).flatMap(rlibs);
  assert(facade.length === 1, `Cargo must report one ${name} rlib`);
  const crates = Object.fromEntries(artifacts.filter(m => m.target?.name?.startsWith('rhizomatic') && m.target.kind?.some(k => k === 'rlib' || k === 'lib') && rlibs(m).length === 1).map(m => [m.target.name, rlibs(m)[0]]));
  return { rlib: facade[0], crates, dependencies: [...new Set(artifacts.flatMap(m => m.filenames).map(f => dirname(f)))].sort() };
}
export async function generateRustInventory(binary, repository = root) { return JSON.parse(await processOutput(binary, [repository], { cwd: repository })); }
export function readRustInternals(repository = root, layout = rustSource) {
  const files = [...new Set([...layout.modules.map(layout.sourcePath), ...Object.values(layout.packageRoots)])].sort();
  const sources = Object.fromEntries(files.map(path => [path, readFileSync(join(repository, path), 'utf8')]));
  return { record: read(join(repository, 'contracts/command/rust-internal.json')), sources };
}
// SPEC-19 stage D §5: the frozen record of the facade. Each path of the facade, the item that
// defines it, its kind, its cfg and whether it is doc(hidden), as the generator reads them. D3
// moves the files and must leave this record unchanged.
export const facadeRecordPath = 'contracts/command/rust-facade.json';
export function rustFacadeRecord(actual, layout = rustSource) {
  return { format: 'rhizomatic-rust-facade/1', about: 'Generated by node tools/check-rust-command-boundaries.mjs --adopt-facade. Every path of the facade package: each public module of its root, each public item of that module with its methods and trait items, and each root item; the item that defines it; its kind; its cfg (the declaration in the facade, then the item); and doc(hidden) on either. The methods of a type re-exported by another path are not listed. The gate compares the live facade with this file and refuses any difference.', package: layout.facadePackage, paths: actual.facade.map(sortedKeys) };
}
export function compareRustFacade(actual, record) {
  assert(record?.format === 'rhizomatic-rust-facade/1' && Array.isArray(record.paths) && Array.isArray(actual.facade), 'invalid Rust facade record');
  const want = new Map(record.paths.map(p => [p.path, stable(p)])), got = new Map(actual.facade.map(p => [p.path, stable(p)]));
  assert(want.size === record.paths.length && got.size === actual.facade.length, 'a Rust facade path is listed twice');
  const differences = [
    ...[...want.keys()].filter(k => !got.has(k)).map(k => `removed ${k}`),
    ...[...got.keys()].filter(k => !want.has(k)).map(k => `added ${k}`),
    ...[...got.keys()].filter(k => want.has(k) && want.get(k) !== got.get(k)).map(k => `changed ${k}`),
  ];
  assert(differences.length === 0, `the Rust facade differs from ${facadeRecordPath}: ${differences.join('; ')}. A facade path keeps its item, its cfg and its doc visibility (SPEC-19 stage D §5). Run node tools/check-rust-command-boundaries.mjs --adopt-facade only for a reviewed change of the facade`);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const binary = await buildRustInventoryGenerator();
  const actual = await generateRustInventory(binary);
  const path = join(root, 'contracts/command/rust-exports.json');
  const boundaries = read(join(root, 'contracts/command/BOUNDARIES.json'));
  const internals = readRustInternals();
  if (process.argv.includes('--adopt')) for (const line of adoptInventoryFile(path, actual, boundaries, { internals })) console.log(line);
  if (process.argv.includes('--adopt-facade')) writeFileSync(join(root, facadeRecordPath), JSON.stringify(rustFacadeRecord(actual), null, 2) + '\n');
  compareRustFacade(actual, read(join(root, facadeRecordPath)));
  validateRustBoundaries(actual, read(path), boundaries, { internals, api: existsSync(join(root, 'contracts/command/API.json')) ? read(join(root, 'contracts/command/API.json')).contracts : [] });
  console.log(`Rust boundaries: ${actual.exports.length} classified exports and ${actual.dependencies.length} AST dependency records checked against live source, ${internals.record.functions.length} internal functions against contracts/command/rust-internal.json, ${actual.crates.length} packages against the Rust source map, and ${actual.facade.length} facade paths against ${facadeRecordPath}.`);
}
