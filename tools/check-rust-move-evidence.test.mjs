// The refusals of tools/check-rust-move-evidence.mjs (SPEC-19 stage D §5), each planted on a copy
// of the live tree or on a small log. Each case is a reproduction from review rounds 1 and 2 of
// D3, and each calls the function that the CLI calls.
//   node --test tools/check-rust-move-evidence.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { rustSource } from './package-boundary-scan.mjs';
import {
  checkFiles, checkInventory, checkPaths, checkReceiptFamilies, checkReceipts, checkTestsThatRan, permittedLiterals,
  receiptPrefixes, rootLines,
} from './check-rust-move-evidence.mjs';

const root = resolve(import.meta.dirname, '..');
const scratch = body => {
  const dir = mkdtempSync(join(tmpdir(), 'rhz-move-evidence-test-'));
  try { return body(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const put = (dir, path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };

// Finding 1: a test that the base ran as `ok` and the head ignores is refused.
const run = (program, tests) => [`     Running ${program}`, ...tests.map(([name, result]) => `test ${name} ... ${result}`), ''].join('\n');
const units = (eval_) => [
  run('unittests lib.rs (target/debug/deps/rhizomatic_algebra-0a1b)', [['eval::a_budget_turns_the_child_memo_off', eval_], ['eval::deterministic_logical_visitation', 'ok']]),
  run('unittests lib.rs (target/debug/deps/rhizomatic_store-0a1b)', Array.from({ length: 26 }, (_, i) => [`memory_store::t${i}`, 'ok'])),
  run('unittests lib.rs (target/debug/deps/rhizomatic_peer-0a1b)', [['materialization_source::capture_checker_owns_its_basis_after_native_source_mutation', 'ok']]),
].join('');
test('a test that ran ok at the base and is ignored at the head is refused (finding 1)', () => {
  assert.deepEqual(checkTestsThatRan(units('ok'), units('ok'), rustSource).problems, []);
  const { problems } = checkTestsThatRan(units('ok'), units('ignored'), rustSource);
  assert.ok(problems.includes('lost, renamed or a changed result: unit rhizomatic_algebra\teval::a_budget_turns_the_child_memo_off\tok'), problems.join('\n'));
});

// Finding 2: every receipt family that the tree emits is compared, each family must occur in
// both logs, and an unnamed family is refused.
test('the receipt list is every family that the Rust tests, examples and sources print (finding 2)', () => scratch(dir => {
  assert.deepEqual(checkReceiptFamilies([['live', root, rustSource]]), []);
  for (const family of ['materialization-assertion', 'materialization-m2-assertion', 'materialization-m3-assertion']) assert.ok(receiptPrefixes.includes(family), family);
  for (const at of [...rustSource.sourceRoots, `${rustSource.directory}/tests`, `${rustSource.directory}/examples`]) cpSync(join(root, at), join(dir, at), { recursive: true });
  put(dir, `${rustSource.directory}/tests/planted.rs`, '#[test]\nfn planted() {\n    println!(\n        "materialization-m9-assertion:{}",\n        1\n    );\n}\n');
  assert.deepEqual(checkReceiptFamilies([['planted', dir, rustSource]]), [`the planted tree emits the receipt families ${[...receiptPrefixes, 'materialization-m9-assertion'].sort().join(', ')}; the list names ${receiptPrefixes.join(', ')}`]);
}));
const allFamilies = receiptPrefixes.map(p => `${p}:a`).join('\n');
test('a changed receipt of an assertion family, or a family that the list does not name, is refused (finding 2)', () => {
  const log = receipt => `${allFamilies}\ntest x ... ok${receipt}\n`;
  const assertion = 'materialization-m3-assertion:{"id":"a","assertions":["x"]}';
  assert.deepEqual(checkReceipts(log(assertion), log(assertion)).problems, []);
  assert.match(checkReceipts(log(assertion), log(assertion.replace('"x"', '"y"'))).problems.join('\n'), /the receipt lines differ/);
  assert.match(checkReceipts(log(assertion), log(assertion) + 'materialization-m9-assertion:{}\n').problems.join('\n'), /the head log has receipts of the family materialization-m9-assertion/);
});
test('two receipt logs filtered down to one family are refused: every family must occur in both (round 2, finding 1)', () => {
  const visitation = Array.from({ length: 6 }, (_, i) => `materialization-visitation:case${i}:1:2:max-pending-per-frame=1`).join('\n') + '\n';
  const { problems } = checkReceipts(visitation, visitation);
  for (const p of receiptPrefixes.filter(p => p !== 'materialization-visitation'))
    for (const side of ['base', 'head']) assert.ok(problems.includes(`the ${side} log has no receipt of the family ${p}`), `${side} ${p}: ${problems.join('\n')}`);
});

// Finding 3: a stale copy at an old path is refused by the file check that the CLI runs. The base
// is the live tree with the three include_str! literals at their old depth, in the same layout.
const copyRust = dir => {
  for (const at of [...rustSource.sourceRoots, ...rustSource.manifests]) cpSync(join(root, at), join(dir, at), { recursive: true });
};
test('a stale copy of a moved file at its old path is refused (finding 3)', () => scratch(dir => {
  const base = join(dir, 'base'), head = join(dir, 'head');
  copyRust(base);
  copyRust(head);
  for (const module of Object.keys(permittedLiterals)) {
    const at = join(base, rustSource.sourcePath(module));
    writeFileSync(at, readFileSync(at, 'utf8').replaceAll('"../../../../../vectors/', '"../../../vectors/'));
  }
  assert.deepEqual(checkFiles(base, head, rustSource, rustSource).problems, []);
  const old = `${rustSource.facadeRoot.replace(/lib\.rs$/, '')}delta.rs`;
  put(head, old, readFileSync(join(root, rustSource.sourcePath('delta'))));
  assert.deepEqual(checkFiles(base, head, rustSource, rustSource).problems, [`${old}: a Rust source file at the head that the map does not name (a stale copy at an old path?)`]);
}));

// Finding 4: a forwarding row of the facade with a wrong definedAt is refused by the inventory
// check that the CLI runs. The base is the live inventory less the rows that the move adds.
test('a forwarding dependency row with a wrong definedAt or owner is refused (finding 4)', () => {
  const head = JSON.parse(readFileSync(join(root, 'contracts/command/rust-exports.json'), 'utf8'));
  const roots = rootLines(root, rustSource);
  const added = r => r.source === rustSource.facadeRoot ? (r.definition === 'reexport' && roots.reexports.includes(r.symbol) && r.id === `rust:lib:${r.symbol}`) || (r.form === 'syn-import' && roots.reexports.includes(r.route) && r.target === `crate::${r.route}`)
    : r.sourceRegion === 'crate-root' || (r.definition === 'module' && r.symbol.endsWith('_internal'));
  const base = { exports: head.exports.filter(r => !added(r)), dependencies: head.dependencies.filter(r => !added(r)) };
  assert.deepEqual(checkInventory(base, head, rustSource, roots).problems, []);
  const at = head.dependencies.findIndex(r => r.source === rustSource.facadeRoot && r.target === 'crate::alias');
  for (const [change, refusal] of [[{ definedAt: 'crate::alias::relation_signature' }, 'definedAt crate::alias::relation_signature is not its target crate::alias'], [{ definitionOwner: 'storage' }, 'definitionOwner storage is not delta, the owner that the base records for crate::alias']]) {
    const planted = { ...head, dependencies: head.dependencies.map((r, i) => (i === at ? { ...r, ...change } : r)) };
    assert.match(checkInventory(base, planted, rustSource, roots).problems.join('\n'), new RegExp(refusal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

// Finding 5: only the path constants of tests/support/rust_source.rs may change.
test('a change of rust_source.rs other than its path constants is refused (finding 5)', () => scratch(dir => {
  const file = `${rustSource.directory}/tests/support/rust_source.rs`;
  const head = readFileSync(join(root, file), 'utf8');
  const element = head.split('\n').find(l => /^\s+concat!/.test(l));
  put(join(dir, 'base'), file, head.replace(`${element}\n`, ''));
  put(join(dir, 'head'), file, head);
  assert.deepEqual(checkPaths(join(dir, 'base'), join(dir, 'head'), rustSource, rustSource).problems, []);
  put(join(dir, 'head'), file, head.replace('/// The module `reactor`.', '/// The module `reactor`, and more.') + 'pub fn extra() {}\n');
  assert.deepEqual(checkPaths(join(dir, 'base'), join(dir, 'head'), rustSource, rustSource).problems, [
    `${file}: a changed line that is not a path constant: "/// The module \`reactor\`."`,
    `${file}: a changed line that is not a path constant: "/// The module \`reactor\`, and more."`,
    `${file}: a changed line that is not a path constant: "pub fn extra() {}"`,
  ]);
}));
