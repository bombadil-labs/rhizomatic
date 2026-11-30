// SPEC-19 D-12: every `cargo test` call that selects tests by a filter names its package, and
// the tool fails unless the run reports the named passes that its filters require.
//   node --test tools/cargo-test-count.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { requireNamedPasses, rustTestProgramPackage, rustUnitTestPackage } from './cargo-test-count.mjs';
import { rustSource } from './package-boundary-scan.mjs';

const ok = (names) => names.map((n) => `test ${n} ... ok\n`).join('') + `\ntest result: ok. ${names.length} passed; 0 failed; 0 ignored; 0 measured; 9 filtered out\n`;

test('one named pass per exact filter: zero, two, a longer name, a stray test or a count that differs is refused', () => {
  assert.deepEqual(requireNamedPasses(ok(['eval::deterministic_logical_visitation']), ['eval::deterministic_logical_visitation']), ['eval::deterministic_logical_visitation']);
  assert.throws(() => requireNamedPasses(ok([]), ['eval::deterministic_logical_visitation']), /the filter eval::deterministic_logical_visitation matched no test\. In a workspace, a filter on the wrong package passes with zero tests/);
  assert.throws(() => requireNamedPasses(ok([]), []), /the count needs the name of each filter; it has none/);
  assert.throws(() => requireNamedPasses(ok(['eval::deterministic_logical_visitation_smoke']), ['eval::deterministic_logical_visitation']), /matched no test/);
  assert.throws(() => requireNamedPasses(ok(['a::x_one', 'a::x_one']), ['a::x_one']), /matched 2 tests/);
  assert.throws(() => requireNamedPasses(ok(['a::x_one', 'b::other']), ['a::x_one']), /tests that no filter names ran: b::other/);
  assert.throws(() => requireNamedPasses(ok(['a::x_one']).replace('1 passed', '2 passed'), ['a::x_one']), /reports 2 passed and 1 started tests; the filters require exactly 1/);
  assert.throws(() => requireNamedPasses('test a::x_one ... ignored\ntest result: ok. 0 passed; 0 failed; 1 ignored;\n', ['a::x_one']), /matched no test/);
  const interleaved = 'test a::x_one ... receipt:1\nok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored;\n';
  assert.deepEqual(requireNamedPasses(interleaved, ['a::x_one']), ['a::x_one'], 'output of the test between its name and its result');
});
test('module filters: each needs a named pass, and the passes equal the started tests', () => {
  requireNamedPasses(ok(['m::a', 'm::b', 'n::c']), ['m::', 'n::'], { each: 'some' });
  assert.throws(() => requireNamedPasses(ok(['m::a']), ['m::', 'n::'], { each: 'some' }), /the filter n:: matched no test/);
  assert.throws(() => requireNamedPasses(ok(['m::a', 'm::b']).replace('2 passed', '1 passed'), ['m::'], { each: 'some' }), /reports 1 passed and 2 started/);
});

// The workspace form: two packages, and the unit test is in the second. A filter on the first
// package matches no test, and cargo exits 0; the count refuses that run.
test('workspace form: a filter on the wrong package passes cargo with zero tests, and the count refuses it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rhz-cargo-count-'));
  const files = {
    'Cargo.toml': '[workspace]\nmembers = ["a", "b"]\nresolver = "2"\n',
    'a/Cargo.toml': '[package]\nname = "a"\nversion = "0.0.0"\nedition = "2021"\n[lib]\npath = "a.rs"\n',
    'a/a.rs': 'pub fn a() {}\n',
    'b/Cargo.toml': '[package]\nname = "b"\nversion = "0.0.0"\nedition = "2021"\n[lib]\npath = "b.rs"\n',
    'b/b.rs': '#[cfg(test)]\nmod tests {\n    #[test]\n    fn only_in_b() {}\n}\n',
  };
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  const env = { ...process.env, CARGO_TARGET_DIR: join(dir, 'target'), PATH: join(homedir(), '.cargo/bin') + delimiter + process.env.PATH };
  const cargo = (pkg) => {
    const p = spawnSync(process.env.CARGO ?? 'cargo', ['test', '--quiet', '--manifest-path', join(dir, 'Cargo.toml'), '-p', pkg, '--lib', '--', '--exact', 'tests::only_in_b'], { encoding: 'utf8', env });
    assert.equal(p.status, 0, p.stdout + p.stderr);
    return p.stdout + p.stderr;
  };
  try {
    const wrong = cargo('a');
    assert.match(wrong, /0 passed/);
    assert.throws(() => requireNamedPasses(wrong.replace(/^\.+$/gm, ''), ['tests::only_in_b']), /matched no test/);
    const right = spawnSync(process.env.CARGO ?? 'cargo', ['test', '--manifest-path', join(dir, 'Cargo.toml'), '-p', 'b', '--lib', '--', '--exact', 'tests::only_in_b'], { encoding: 'utf8', env });
    assert.deepEqual(requireNamedPasses(right.stdout + right.stderr, ['tests::only_in_b']), ['tests::only_in_b']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// The sweep: each cargo test call of a tool that selects a test target names `-p` and checks
// the count, and the CI and agent-rules calls name the facade package.
const tools = new URL('./', import.meta.url);
// The top-level arguments of the call that starts at `open` (the index of its `(`), split at
// commas outside brackets and strings.
const callArguments = (text, open) => {
  const args = [];
  let depth = 0, quote = null, start = open + 1;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"' || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c) && --depth === 0) { args.push(text.slice(start, i).trim()); return args; }
    else if (c === ',' && depth === 1) { args.push(text.slice(start, i).trim()); start = i + 1; }
  }
  throw new Error(`an unclosed call: ${text.slice(open, open + 80)}`);
};
// Each call site. The sweep finds each array that starts `['test',` (any spacing), parses its
// elements as tokens (split at top-level commas, whitespace trimmed, newlines included), and
// refuses an element in a form it does not read: a quoted string, a name, a spread `...name`, or
// a call `name('text')`. A run with `--lib` or `--test` must hold `-p` from the map, and the lines
// from the array to its end must hold exactly one count call. The count's first argument is that
// run, or the name the run was given there. Its second argument, its own name list, equals the
// filters of the run: the same spread list, or an array literal of the same strings in order. A
// filter is a string after `--` that is not a flag, or a spread list. A call with `--exact`
// counts one pass per filter; a call without it counts module filters with `each:'some'`.
const tokenForms = [/^'[^'\\]*'$/, /^\.\.\.\w+$/, /^\w+$/, /^\w+\('[^'\\]*'\)$/];
const tokens = (text, open, name) => {
  const list = callArguments(text, open);
  for (const t of list) assert(tokenForms.some(f => f.test(t)), `${name}: the sweep does not read the element ${JSON.stringify(t)} of ${text.slice(open, open + 60)}`);
  return list;
};
export function cargoTestCallSites(text, name) {
  const sites = [];
  for (const m of text.matchAll(/\[\s*'test'\s*,/g)) {
    const elements = tokens(text, m.index, name);
    if (!elements.includes("'--lib'") && !elements.includes("'--test'")) continue;
    const close = (() => { let depth = 0, quote = null; for (let i = m.index; i < text.length; i++) { const c = text[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; } if (`'"\``.includes(c)) quote = c; else if ('([{'.includes(c)) depth++; else if (')]}'.includes(c) && --depth === 0) return i; } })();
    const from = text.lastIndexOf('\n', m.index) + 1, to = text.indexOf('\n', close) === -1 ? text.length : text.indexOf('\n', close);
    const region = text.slice(from, to), array = text.slice(m.index, close + 1);
    const dash = elements.indexOf("'--'");
    const after = dash === -1 ? [] : elements.slice(dash + 1);
    const filters = after.filter(e => /^'[^-]/.test(e) || e.startsWith('...'));
    const exact = after.includes("'--exact'");
    assert(dash !== -1 && filters.length > 0, `${name}: ${array} puts no filter after --`);
    const p = elements.indexOf("'-p'");
    assert(p !== -1 && /^(rustTestProgramPackage|rustUnitTestPackage\('\w+'\))$/.test(elements[p + 1] ?? ''), `${name}: ${array} names no package from the map`);
    const at = region.indexOf('requireNamedPasses(');
    assert(at !== -1 && region.indexOf('requireNamedPasses(', at + 1) === -1, `${name}: the run ${array} needs exactly one count call on its lines`);
    const [run, names, options = ''] = callArguments(region, at + 'requireNamedPasses'.length);
    const variable = /^\w+$/.test(run) ? new RegExp(`\\b${run}\\s*=\\s*run\\(`).exec(region) : null;
    assert(run.includes(array) || (variable && region.indexOf(array) > variable.index), `${name}: the count call does not count the run ${array}`);
    const spread = filters.length === 1 && filters[0].startsWith('...') ? filters[0].slice(3) : null;
    const own = names.startsWith('[') ? tokens(names, 0, name) : null;
    if (spread) assert.equal(names, spread, `${name}: the count call's own names ${names} differ from the filters ...${spread} of ${array}`);
    else assert.deepEqual(own, filters, `${name}: the count call's own names ${names} differ from the filters ${filters.join(', ')} of ${array}`);
    assert.equal(/each:'some'/.test(options), !exact, `${name}: ${array} ${exact ? 'runs one test with --exact, so the count is one pass per filter' : 'runs module filters, so the count is each:\'some\''}`);
    sites.push(filters);
  }
  return sites;
}
test('the sweep reads the filters of a run whatever the spacing, and refuses an element it does not read', () => {
  const line = (array, names) => `requireNamedPasses(run(cargo,${array},'x'),${names},{label:'x'});\n`;
  const base = "['test','-p',rustUnitTestPackage('eval'),'--lib','--','--exact','eval::a'";
  assert.equal(cargoTestCallSites(line(base + ']', "['eval::a']"), 't').length, 1);
  for (const gap of [', ', ',\t', ',\n  ']) assert.throws(() => cargoTestCallSites(line(`${base}${gap}'eval::missing_regression']`, "['eval::a']"), 't'), /own names \['eval::a'\] differ from the filters 'eval::a', 'eval::missing_regression'/);
  assert.throws(() => cargoTestCallSites(line(base + ",`eval::${x}`]", "['eval::a']"), 't'), /does not read the element/);
});
test('each filtered cargo test call of the tools names its package and has its own count', () => {
  const calls = [];
  for (const name of readdirSync(tools).filter((n) => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    for (const filters of cargoTestCallSites(readFileSync(new URL(name, tools), 'utf8'), name)) calls.push([name, filters.join(' ')]);
  }
  assert.deepEqual(calls.map(c => c[0]).sort(), ['check-evidence-acceptance.mjs', 'check-materialization-acceptance.mjs', 'check-materialization-acceptance.mjs', 'check-materialization-acceptance.mjs', 'check-materialization-acceptance.mjs', 'check-materialization-m3-acceptance.mjs']);
  assert.equal(rustTestProgramPackage, rustSource.facadePackage);
  assert.equal(rustUnitTestPackage('eval'), rustSource.map.packages.algebra);
  assert.equal(rustUnitTestPackage('materialization_source'), rustSource.map.packages.peer);
});
test('the release cost rails of CI and the agent rules name the facade package and pipe into the count', () => {
  const runs = (text) => text.split('\n').filter((l) => /cargo test[^`,]*--(lib|test)\b/.test(l));
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', tools), 'utf8');
  const rules = readFileSync(new URL('../docs/process/agent-rules.md', tools), 'utf8');
  for (const line of [...runs(ci), ...runs(rules)]) assert(line.includes(`-p ${rustTestProgramPackage} --test`), `${line.trim()} must name -p ${rustTestProgramPackage}`);
  const rails = ['store_views::a_per_view_scan_in_the_release_turns_rail_four_red', 'store_views::a_per_view_scan_turns_the_held_views_rail_red'];
  const step = ci.slice(ci.indexOf('cost rails in release mode'), ci.indexOf('WASM witness builds'));
  assert.match(step, new RegExp(`--ignored --exact \\\\\\s+${rails[0]} \\\\\\s+${rails[1]} 2>&1 \\| tee "\\$RUNNER_TEMP/cost-rails\\.log"\\s+node \\.\\./\\.\\./tools/cargo-test-count\\.mjs --exact \\\\\\s+${rails[0]} \\\\\\s+${rails[1]} < "\\$RUNNER_TEMP/cost-rails\\.log"`), 'the CI cost rails pipe into the count of their two exact names');
  assert(step.includes('set -o pipefail'));
  assert(rules.includes(`--ignored --exact ${rails.join(' ')} 2>&1 | node ../../tools/cargo-test-count.mjs --exact ${rails.join(' ')}\``));
  const cost = readFileSync(new URL('../implementations/rust/tests/store_cost.rs', tools), 'utf8');
  const tests = (cost.match(/#\[test\]/g) ?? []).length - (cost.match(/#\[ignore\b/g) ?? []).length;
  assert(rules.includes(`store_cost:: 2>&1 | node ../../tools/cargo-test-count.mjs --some store_cost:: --passes ${tests}\``), `the agent rules require the ${tests} store_cost tests`);
  assert(rules.includes(`the cost rail, ${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][tests]} tests`));
});
test('the count runs as a step of a shell pipe', () => {
  const cli = (args, input) => spawnSync(process.execPath, [new URL('cargo-test-count.mjs', tools).pathname, ...args], { input, encoding: 'utf8' });
  assert.equal(cli(['--exact', 'a::x'], ok(['a::x'])).status, 0);
  assert.equal(cli(['--exact', 'a::x'], ok([])).status, 1);
  assert.equal(cli(['--some', 'm::', '--passes', '2'], ok(['m::a', 'm::b'])).status, 0);
  assert.match(cli(['--some', 'm::', '--passes', '3'], ok(['m::a', 'm::b'])).stderr, /reports 2 passed; 3 must pass/);
  assert.equal(cli(['--exact', 'a::x'], ok(['a::x']).replace('test result: ok.', 'test result: FAILED.')).status, 1);
});
