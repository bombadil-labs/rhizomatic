#!/usr/bin/env node
// SPEC-19 stage D: the checks of the Rust workspace that read Cargo itself, not the manifest text.
//   node tools/check-rust-workspace.mjs
// D-3. `cargo metadata` gives the default members and the workspace members. The two sets of
//   package ids are equal, the facade at the root included, and every directory under `crates/`
//   is a member. `cargo fmt --check` formats every file of every member that the Rust map names.
// D-4. One form: a file of a member names a lower crate's module as `crate::<module>`, through its
//   root's private `use` line. No file other than a crate root names a tier crate
//   (`rhizomatic_algebra`), and the facade root names one only in `pub use rhizomatic_<c>::<m>;`.
// D-10. The feature `wrong-holders` belongs to the peer package, and the build shows where it is
//   on. The feature-off gate (`cargo clippy --lib -- -D warnings`, run here with Cargo's JSON
//   messages) checks every workspace package, and no compiler invocation of the peer package or
//   the facade has the feature. The build of the `witness` test program
//   (`cargo build -p rhizomatic --test witness`) has it on the peer package. A dependency
//   anywhere in the workspace that turns the feature on makes the first observation fail.
// The CLI runs all three on the live workspace. The D-10 build of the witness program links the
// test program, so CI runs this after `cargo test`, when that build is fresh.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rustSource } from './package-boundary-scan.mjs';

const root = resolve(import.meta.dirname, '..');
const FEATURE = 'wrong-holders';

export function cargo(args, { cwd, env = {}, allowFailure = false } = {}) {
  const result = spawnSync(process.env.CARGO ?? 'cargo', args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) throw Error(`cargo ${args.join(' ')} exited ${result.status}:\n${result.stderr}${result.stdout.split('\n').filter(l => l.includes('"rendered"')).map(l => JSON.parse(l).message?.rendered ?? '').join('')}`);
  return result;
}

// D-3 from `cargo metadata`: the default members are the workspace members, the root included,
// and `crates/` holds members only.
export function checkWorkspaceMembers(metadata, directory) {
  const problems = [];
  const members = new Set(metadata.workspace_members);
  const defaults = new Set(metadata.workspace_default_members ?? []);
  const byId = new Map(metadata.packages.map(p => [p.id, p]));
  const name = id => byId.get(id)?.name ?? id;
  const rootManifest = resolve(directory, 'Cargo.toml');
  const facade = metadata.packages.find(p => resolve(p.manifest_path) === rootManifest);
  if (!facade || !members.has(facade.id)) problems.push('the package at the workspace root is not a workspace member');
  for (const id of members) if (!defaults.has(id)) problems.push(`the workspace member ${name(id)} is not a default member, so a plain cargo command skips it (D-3)`);
  for (const id of defaults) if (!members.has(id)) problems.push(`the default member ${name(id)} is not a workspace member (D-3)`);
  const memberDirectories = new Set([...members].map(id => resolve(byId.get(id).manifest_path, '..')));
  const crates = join(directory, 'crates');
  if (existsSync(crates))
    for (const e of readdirSync(crates, { withFileTypes: true }))
      if (!memberDirectories.has(resolve(crates, e.name))) problems.push(`crates/${e.name} is not a workspace member (D-3)`);
  return problems;
}

// D-3: `cargo fmt --check` from the workspace root reaches every file of the map. `rustfmt
// --verbose` prints `Formatting <file>` for each file that it reads.
export function checkFormatCoverage(fmtOutput, repository, layout = rustSource) {
  const formatted = new Set([...fmtOutput.matchAll(/^Formatting (.+?)\s*$/gm)].map(m => relative(repository, resolve(m[1])).split(sep).join('/')));
  const files = [...layout.modules.map(layout.sourcePath), ...Object.values(layout.packageRoots)];
  return files.filter(f => !formatted.has(f)).map(f => `cargo fmt does not format ${f}: every member's files must be in the formatter's reach (D-3)`);
}

// D-4: the tier crates by their library names, and the facade's re-export lines.
export function checkOneForm(read, layout = rustSource) {
  const problems = [];
  const tiers = Object.fromEntries(layout.crates.filter(c => layout.map.packages[c] !== layout.facadePackage).map(c => [layout.map.packages[c].replaceAll('-', '_'), c]));
  const named = new RegExp(`\\b(${Object.keys(tiers).join('|')})\\b`);
  const roots = new Set(Object.values(layout.packageRoots));
  for (const module of layout.modules) {
    const path = layout.sourcePath(module);
    if (roots.has(path)) continue;
    read(path).split('\n').forEach((line, i) => {
      if (named.test(line)) problems.push(`${path}:${i + 1} names a tier crate: ${line.trim()}. A file names a module of a lower crate as crate::<module>, and its crate root brings it in with a private use line (D-4)`);
    });
  }
  read(layout.facadeRoot).split('\n').forEach((line, i) => {
    const m = named.exec(line);
    if (!m) return;
    const reexport = /^pub use (\w+)::(\w+);$/.exec(line);
    const crate = reexport && tiers[reexport[1]];
    if (!crate || !layout.modules.includes(reexport[2]) || layout.crateOf(reexport[2]) !== crate)
      problems.push(`${layout.facadeRoot}:${i + 1} names a tier crate outside a module re-export \`pub use rhizomatic_<crate>::<module>;\` of the map: ${line.trim()} (D-5)`);
  });
  return problems;
}
export const oneFormFiles = (repository, layout = rustSource) => ({
  read: path => readFileSync(join(repository, path), 'utf8'),
  // The tests, examples and tools name the facade only (`rhizomatic::`).
  outside: ['tests', 'examples'].flatMap(d => walk(join(repository, layout.directory, d))).concat(readdirSync(join(repository, 'tools')).filter(n => n.endsWith('.rs')).map(n => join(repository, 'tools', n))),
});
const walk = dir => existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.rs') ? [join(dir, e.name)] : []) : [];
export function checkOutsideNamesFacadeOnly(files, repository, layout = rustSource) {
  const named = new RegExp(`\\b(${layout.crates.filter(c => layout.map.packages[c] !== layout.facadePackage).map(c => layout.map.packages[c].replaceAll('-', '_')).join('|')})\\b`);
  const problems = [];
  // A line comment is not read: the inventory generator explains the workspace edge in one.
  for (const file of files) readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (named.test(line.replace(/\/\/.*$/, ''))) problems.push(`${relative(repository, file).split(sep).join('/')}:${i + 1} names a tier crate: ${line.trim()}. Tests, examples and tools use the facade's paths (rhizomatic::) (D-5)`);
  });
  return problems;
}

// D-10: the features that Cargo passed to each compiler invocation, read from its JSON messages:
// for each package name, the feature lists of its library units.
export function libraryFeatures(jsonLines) {
  const out = new Map();
  for (const line of jsonLines.split('\n')) {
    if (!line.startsWith('{')) continue;
    const m = JSON.parse(line);
    if (m.reason !== 'compiler-artifact' || !m.target.kind.some(k => ['lib', 'rlib', 'cdylib'].includes(k))) continue;
    const name = /#([^@]+)@/.exec(m.package_id)?.[1] ?? m.package_id.split(' ')[0];
    if (!out.has(name)) out.set(name, []);
    out.get(name).push(m.features);
  }
  return out;
}
export function checkFeatureOff(features, members, layout = rustSource) {
  const problems = [];
  for (const name of members) if (!features.has(name)) problems.push(`the feature-off clippy did not check the library of ${name}; it must cover the workspace (D-10)`);
  for (const name of [layout.map.packages.peer, layout.facadePackage])
    for (const list of features.get(name) ?? [])
      if (list.includes(FEATURE)) problems.push(`the feature-off clippy compiled ${name} with the feature ${FEATURE}: a dependency turns it on (D-10)`);
  return problems;
}
export function checkFeatureOn(features, layout = rustSource) {
  const peer = features.get(layout.map.packages.peer) ?? [];
  if (peer.length === 0) return [`the build of the witness program has no library unit of ${layout.map.packages.peer} (D-10)`];
  return peer.some(list => !list.includes(FEATURE)) ? [`the build of the witness program compiled ${layout.map.packages.peer} without the feature ${FEATURE} (D-10)`] : [];
}
export const FEATURE_OFF_ARGS = ['clippy', '--lib', '--message-format=json', '--', '-D', 'warnings'];
export const witnessBuildArgs = (layout = rustSource) => ['build', '-p', layout.facadePackage, '--test', 'witness', '--message-format=json'];
export function observeFeatures(directory, { env, layout = rustSource } = {}) {
  const metadata = JSON.parse(cargo(['metadata', '--format-version', '1', '--no-deps'], { cwd: directory, env }).stdout);
  const members = metadata.packages.filter(p => metadata.workspace_members.includes(p.id)).map(p => p.name);
  const off = checkFeatureOff(libraryFeatures(cargo(FEATURE_OFF_ARGS, { cwd: directory, env }).stdout), members, layout);
  const on = checkFeatureOn(libraryFeatures(cargo(witnessBuildArgs(layout), { cwd: directory, env }).stdout), layout);
  return { off, on };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const directory = join(root, rustSource.directory);
  const metadata = JSON.parse(cargo(['metadata', '--format-version', '1', '--no-deps'], { cwd: directory }).stdout);
  const files = oneFormFiles(root);
  const problems = [
    ...checkWorkspaceMembers(metadata, directory),
    ...checkFormatCoverage(cargo(['fmt', '--check', '--', '--verbose'], { cwd: directory }).stdout, root),
    ...checkOneForm(files.read),
    ...checkOutsideNamesFacadeOnly(files.outside, root),
  ];
  const { off, on } = observeFeatures(directory);
  problems.push(...off, ...on);
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`Rust workspace: ${metadata.workspace_members.length} packages, all default members; cargo fmt reaches every file; one path form; ${FEATURE} off in the feature-off clippy of every package and on in the witness build.`);
}
