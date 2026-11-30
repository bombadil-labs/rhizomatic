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

test('one named pass per filter: zero, two, a stray test or a count that differs is refused', () => {
  assert.deepEqual(requireNamedPasses(ok(['eval::tests::deterministic_logical_visitation']), ['deterministic_logical_visitation']), ['eval::tests::deterministic_logical_visitation']);
  assert.throws(() => requireNamedPasses(ok([]), ['deterministic_logical_visitation']), /the filter deterministic_logical_visitation matched no test\. In a workspace, a filter on the wrong package passes with zero tests/);
  assert.throws(() => requireNamedPasses(ok(['a::x_one', 'b::x_one']), ['x_one']), /matched 2 tests/);
  assert.throws(() => requireNamedPasses(ok(['a::x_one', 'b::other']), ['x_one']), /tests that no filter names ran: b::other/);
  assert.throws(() => requireNamedPasses(ok(['a::x_one']).replace('1 passed', '2 passed'), ['x_one']), /reports 2 passed and 1 started tests; the filters require exactly 1/);
  assert.throws(() => requireNamedPasses('test a::x_one ... ignored\ntest result: ok. 0 passed; 0 failed; 1 ignored;\n', ['x_one']), /matched no test/);
  const interleaved = 'test a::x_one ... receipt:1\nok\n\ntest result: ok. 1 passed; 0 failed; 0 ignored;\n';
  assert.deepEqual(requireNamedPasses(interleaved, ['x_one']), ['a::x_one'], 'output of the test between its name and its result');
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
    const p = spawnSync(process.env.CARGO ?? 'cargo', ['test', '--quiet', '--manifest-path', join(dir, 'Cargo.toml'), '-p', pkg, '--lib', 'only_in_b'], { encoding: 'utf8', env });
    assert.equal(p.status, 0, p.stdout + p.stderr);
    return p.stdout + p.stderr;
  };
  try {
    const wrong = cargo('a');
    assert.match(wrong, /0 passed/);
    assert.throws(() => requireNamedPasses(wrong.replace(/^\.+$/gm, ''), ['only_in_b']), /matched no test/);
    const right = spawnSync(process.env.CARGO ?? 'cargo', ['test', '--manifest-path', join(dir, 'Cargo.toml'), '-p', 'b', '--lib', 'only_in_b'], { encoding: 'utf8', env });
    assert.deepEqual(requireNamedPasses(right.stdout + right.stderr, ['only_in_b']), ['tests::only_in_b']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// The sweep: each cargo test call of a tool that selects a test target names `-p` and checks
// the count, and the CI and agent-rules calls name the facade package.
const tools = new URL('./', import.meta.url);
test('every filtered cargo test call of the tools names its package and checks the count', () => {
  const calls = [];
  for (const name of readdirSync(tools).filter((n) => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    const text = readFileSync(new URL(name, tools), 'utf8');
    for (const m of text.matchAll(/\['test',[^\]]*\]/g)) {
      if (!/'--(lib|test)'/.test(m[0])) continue;
      calls.push(name);
      assert.match(m[0], /'-p',(rustTestProgramPackage|rustUnitTestPackage\('\w+'\))/, `${name}: ${m[0]} names no package from the map`);
      assert.match(text, /requireNamedPasses\(/, `${name} runs a filtered cargo test without the count`);
    }
  }
  assert.deepEqual([...new Set(calls)].sort(), ['check-evidence-acceptance.mjs', 'check-materialization-acceptance.mjs', 'check-materialization-m3-acceptance.mjs']);
  assert.equal(calls.length, 6);
  assert.equal(rustTestProgramPackage, rustSource.facadePackage);
  assert.equal(rustUnitTestPackage('eval'), rustSource.map.packages.algebra);
  assert.equal(rustUnitTestPackage('materialization_source'), rustSource.map.packages.peer);
  for (const file of ['../.github/workflows/ci.yml', '../docs/process/agent-rules.md']) {
    const lines = readFileSync(new URL(file, tools), 'utf8').split('\n').filter((l) => /cargo test[^`,]*--(lib|test)\b/.test(l));
    assert(lines.length > 0, file);
    for (const line of lines) assert(line.includes(`-p ${rustTestProgramPackage} --test`), `${file}: ${line.trim()} must name -p ${rustTestProgramPackage}`);
  }
});
