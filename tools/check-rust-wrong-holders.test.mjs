// The Rust wrong holders of the views rails (`ViewQuirk`, `StoreViews::with_quirk`,
// `StoreViewsReader::quirk`) are public only with the feature `wrong-holders`. Without it,
// `ViewQuirk` is `pub(crate)`, so `cargo clippy --lib -- -D warnings` fails (`private_interfaces`)
// on any public item that accepts one. This guard keeps the parts that make that true: the text
// `wrong-holders` appears in the manifests only in pinned lines, so the feature is off by default
// and only the dev-dependency turns it on; `ViewQuirk` is `pub` only under the feature; and CI
// and precheck run the feature-off clippy.
//   node --test tools/check-rust-wrong-holders.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rustLayout, rustMap, rustSource } from './package-boundary-scan.mjs';

const FEATURE_OFF = 'cargo clippy --lib -- -D warnings';
const GATED_PUBLIC = '#[cfg(feature = "wrong-holders")]\n#[derive(Debug, Clone, Copy, PartialEq, Eq)]\npub enum ViewQuirk {';
const PRIVATE = '#[cfg(not(feature = "wrong-holders"))]\n#[derive(Debug, Clone, Copy, PartialEq, Eq)]\n#[allow(dead_code)]\npub(crate) enum ViewQuirk {';

// The pinned lines: the only places where the text `wrong-holders` may appear in a manifest.
// `layout` selects the form. In one crate, the facade declares `wrong-holders = []`. When `peer`
// is its own package (D-10), `peer` declares `wrong-holders = []` and the facade forwards it with
// `wrong-holders = ["<peer package>/wrong-holders"]`. In both, the facade's self dev-dependency
// turns the feature on for the tests. Any other line with the text is refused: a default
// feature, a feature that names it, or a dependency that turns it on. Each pinned line must be
// present once, in its section. tools/check-rust-workspace.mjs checks the build (D-10): it reads
// which features Cargo actually enables.
export function wrongHolderLines(layout = rustSource) {
  const peer = layout.map.packages.peer;
  const forwards = peer !== layout.facadePackage;
  return {
    forwards,
    peer,
    facade: { '[features]': forwards ? `wrong-holders = ["${peer}/wrong-holders"]` : 'wrong-holders = []', '[dev-dependencies]': `${layout.facadePackage} = { path = ".", features = ["wrong-holders"] }` },
    member: forwards ? { '[features]': 'wrong-holders = []' } : null,
  };
}
const pinnedManifest = (label, text, pins) => {
  const problems = [];
  let section = '';
  const seen = new Map();
  for (const line of text.split('\n')) {
    if (/^\s*\[/.test(line)) section = line.trim();
    if (!line.includes('wrong-holders')) continue;
    if (pins[section] === line) seen.set(section, (seen.get(section) ?? 0) + 1);
    else problems.push(`${label}: \`${line.trim()}\` in ${section || 'the top'}; wrong-holders may appear only in the pinned lines (${Object.entries(pins).map(([s, l]) => `${s} ${l}`).join('; ')})`);
  }
  for (const [name, line] of Object.entries(pins))
    if (seen.get(name) !== 1) problems.push(`${label} must hold \`${line}\` once in ${name}`);
  return problems;
};
// `others` maps the path of every other manifest of the layout to its text. It has no pinned line,
// so any line in it that contains `wrong-holders` is refused.
export function checkWrongHolders({ cargo, peerCargo, others = {}, ci, precheck, views, layout = rustSource }) {
  const lines = wrongHolderLines(layout);
  const problems = pinnedManifest('Cargo.toml', cargo, lines.facade);
  if (lines.forwards) problems.push(...pinnedManifest(`the manifest of ${lines.peer}`, peerCargo ?? '', lines.member));
  for (const [path, text] of Object.entries(others)) problems.push(...pinnedManifest(path, text, {}));
  if (!ci.includes(`run: ${FEATURE_OFF}`)) problems.push(`CI must run \`${FEATURE_OFF}\` with the feature off`);
  if (!precheck.includes('cargo clippy -q --lib -- -D warnings')) problems.push('precheck must run the feature-off clippy');
  if (!views.includes(GATED_PUBLIC) || !views.includes(PRIVATE) || views.match(/enum ViewQuirk\b|use [\w:]*ViewQuirk\b/g).length !== 2) problems.push('ViewQuirk must be pub only under the feature and pub(crate) without it');
  return problems;
}

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const live = {
  cargo: read(`../${rustSource.directory}/Cargo.toml`),
  ci: read('../.github/workflows/ci.yml'),
  precheck: read('./precheck.mjs'),
  views: read(`../${rustSource.sourcePath('store_views')}`),
};

test('the Rust wrong holders are public only with the feature wrong-holders, which only the tests turn on', () => {
  const facadeManifest = `${rustSource.directory}/Cargo.toml`;
  const peerManifest = `${rustSource.directory}/${rustSource.map.crateDirectory('peer')}/Cargo.toml`;
  const peerCargo = peerManifest === facadeManifest ? undefined : read(`../${peerManifest}`);
  const others = Object.fromEntries(rustSource.manifests.filter(m => m !== facadeManifest && m !== peerManifest).map(m => [m, read(`../${m}`)]));
  assert.deepEqual(checkWrongHolders({ ...live, peerCargo, others }), []);
});

// Both forms run the same refusals: the one-crate form, and the workspace form of D-10 with a
// fixture manifest pair (the facade forwards, peer declares the feature).
const workspaceLayout = rustLayout({ ...rustMap, packages: { algebra: 'rhizomatic-algebra', store: 'rhizomatic-store', peer: 'rhizomatic-peer', command: 'rhizomatic-command', facade: 'rhizomatic' }, crateDirectory: c => c === 'facade' ? '.' : `crates/${c}` });
const oneCrateLayout = rustLayout({ ...rustMap, packages: Object.fromEntries(Object.keys(rustMap.packages).map(c => [c, 'rhizomatic'])), crateDirectory: () => '.' });
const featureLine = /^wrong-holders = .*$/m;
const forms = {
  'one crate': { ...live, cargo: live.cargo.replace(featureLine, wrongHolderLines(oneCrateLayout).facade['[features]']), peerCargo: undefined, layout: oneCrateLayout },
  workspace: { ...live, cargo: live.cargo.replace(featureLine, wrongHolderLines(workspaceLayout).facade['[features]']), peerCargo: '[package]\nname = "rhizomatic-peer"\n\n[features]\nwrong-holders = []\n', layout: workspaceLayout },
};
for (const [form, base] of Object.entries(forms)) test(`${form}: a default feature, a non-test dependency on it, an ungated ViewQuirk or a missing feature-off clippy is refused`, () => {
  assert.deepEqual(checkWrongHolders(base), []);
  const declared = wrongHolderLines(base.layout).facade['[features]'];
  const broken = (key, from, to) => {
    assert.ok(base[key].includes(from), `the mutation of ${key} applies`);
    return checkWrongHolders({ ...base, [key]: base[key].replace(from, to) }).join('\n');
  };
  const pinned = /wrong-holders may appear only in the pinned lines/;
  assert.match(broken('cargo', declared, `${declared}\ndefault = ["wrong-holders"]`), pinned);
  assert.match(broken('cargo', declared, `${declared}\ndefault = ["rhizomatic-peer/wrong-holders"]`), pinned);
  assert.match(broken('cargo', declared, `${declared}\nrails = ["wrong-holders"]\ndefault = ["rails"]`), pinned);
  assert.match(broken('cargo', declared, `${declared}\ndefault = [\n  "wrong-holders",\n]`), pinned);
  assert.match(broken('cargo', 'tempfile = "3"', 'tempfile = "3"\nrhizomatic = { path = ".", features = ["wrong-holders"] }'), pinned);
  assert.match(broken('cargo', declared, ''), /must hold `wrong-holders = .*` once in \[features\]/);
  assert.match(broken('cargo', 'features = ["wrong-holders"] }', '}'), /must hold `rhizomatic = \{ path = "\.", features = \["wrong-holders"\] \}` once in \[dev-dependencies\]/);
  assert.match(broken('views', PRIVATE, PRIVATE.replace('pub(crate) enum', 'pub enum')), /pub only under the feature/);
  assert.match(broken('views', GATED_PUBLIC, GATED_PUBLIC.replace('#[cfg(feature = "wrong-holders")]\n', '')), /pub only under the feature/);
  assert.match(broken('views', '/// The sizes of', 'pub use self::ViewQuirk as Quirk;\n/// The sizes of'), /pub only under the feature/);
  assert.match(broken('ci', `run: ${FEATURE_OFF}`, 'run: true'), /CI must run/);
  assert.match(broken('precheck', 'cargo clippy -q --lib -- -D warnings', 'true'), /precheck must run/);
  if (form !== 'workspace') return;
  assert.match(broken('peerCargo', 'wrong-holders = []', ''), /the manifest of rhizomatic-peer must hold `wrong-holders = \[\]` once in \[features\]/);
  assert.match(broken('peerCargo', 'wrong-holders = []', 'wrong-holders = []\ndefault = ["wrong-holders"]'), pinned);
  assert.match(broken('peerCargo', 'wrong-holders = []', 'wrong-holders = []\n\n[dependencies]\nrhizomatic-store = { path = "../store", features = ["wrong-holders"] }'), pinned);
  const command = '[package]\nname = "rhizomatic-command"\n\n[dependencies]\nrhizomatic-peer = { path = "../peer" }\n';
  assert.deepEqual(checkWrongHolders({ ...base, others: { 'crates/command/Cargo.toml': command } }), []);
  assert.match(checkWrongHolders({ ...base, others: { 'crates/command/Cargo.toml': command.replace('{ path = "../peer" }', '{ path = "../peer", features = ["wrong-holders"] }') } }).join('\n'), /crates\/command\/Cargo\.toml: `rhizomatic-peer = \{ path = "\.\.\/peer", features = \["wrong-holders"\] \}` in \[dependencies\]; wrong-holders may appear only in the pinned lines/);
  assert.match(checkWrongHolders({ ...forms['one crate'], layout: workspaceLayout, peerCargo: base.peerCargo }).join('\n'), /must hold `wrong-holders = \["rhizomatic-peer\/wrong-holders"\]` once/);
});
