#!/usr/bin/env node
// SPEC-19 stage D3: the evidence for the move of the Rust witness into a workspace
// (spec/19-packages.STAGE-D.PLAN.md §5). It compares two trees of the repository, each a git
// revision or a directory:
//   node tools/check-rust-move-evidence.mjs --base <rev|dir> --head <rev|dir>
//     [--regenerate] [--base-log <file> --head-log <file>] [--base-receipts <file> --head-receipts <file>]
//     [--wasm <module.wasm>]
// 1. Files. The module files of the base are its source files less `lib.rs` and `wasm.rs`. Each
//    is at the head at the path that the head's Rust map gives, byte-identical, except the three
//    `include_str!` literals whose depth changes. The head has no other module file.
// 2. The facade. `contracts/command/rust-facade.json` is the same bytes in both trees. With
//    --regenerate, the record that the live inventory gives at this checkout is the same bytes;
//    the head must then be this checkout's HEAD.
// 3. The inventory. The expected head rows of `contracts/command/rust-exports.json` come from the
//    base rows through the map: the new source path and crate of each row, and a module
//    declaration of the facade root moves to the root of the module's crate. The forwarding rows
//    of the facade root and the rows of the member roots are listed apart, each checked against
//    the head's roots. Every other new, lost or changed row is refused.
// 5. Paths. Under `tests/`, `examples/` and `tools/*.rs` of the Rust directory, the only changes
//    are the five `#[path]` literals of `tests/private_source.rs` and the constants of
//    `tests/support/rust_source.rs`.
// 6. With --wasm, tools/check-rust-wasm-artifact.mjs on the given module.
// 7. With --base-log and --head-log (the output of `cargo test` in each tree): the names of the
//    executed tests are the same. A unit test of the base crate maps to the tier package of its
//    module (2 in algebra, 26 in store, 1 in peer); the programs `witness` and `private_source`,
//    the example and the doc tests keep their names. Every test passed in both. With
//    --base-receipts and --head-receipts (each a run with --nocapture), the receipt lines that
//    the tests print for the vector cases are the same.
// It prints what it compared and exits non-zero on any refusal.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const rustDir = 'implementations/rust';
const problems = [];
const refuse = message => problems.push(message);
const option = name => {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : process.argv[at + 1];
};

// A tree: a directory, or a revision extracted into a scratch directory.
let scratch;
export function tree(spec, label) {
  const dir = resolve(spec);
  if (existsSync(dir) && statSync(dir).isDirectory()) return dir;
  scratch ??= mkdtempSync(join(tmpdir(), 'rhz-rust-move-evidence-'));
  const out = join(scratch, label);
  execFileSync('mkdir', ['-p', out]);
  const archive = execFileSync('git', ['archive', spec, rustDir, 'tools', 'contracts/command'], { cwd: root, maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', out], { input: archive, maxBuffer: 1 << 30 });
  return out;
}
const layoutOf = async dir => (await import(pathToFileURL(join(dir, 'tools/package-boundary-scan.mjs')).href)).rustSource;
const files = (dir, at) => existsSync(join(dir, at)) ? readdirSync(join(dir, at)).filter(n => n.endsWith('.rs')) : [];

// The three permitted edits: a literal `"../../../vectors/<file>"` of `include_str!` becomes
// `"../../../../../vectors/<file>"`, because the file is two directories deeper.
export const permittedLiterals = { eval: 2, materialization_source: 1 };
export function compareModuleFile(module, before, after) {
  if (before.equals(after)) return permittedLiterals[module] ? [`${module}: the ${permittedLiterals[module]} include_str! literals did not change depth`] : [];
  const a = before.toString('utf8').split('\n'), b = after.toString('utf8').split('\n');
  if (a.length !== b.length) return [`${module}: ${a.length} lines at the base, ${b.length} at the head`];
  const changed = a.map((line, i) => [i, line, b[i]]).filter(([, x, y]) => x !== y);
  const literal = /"\.\.\/\.\.\/\.\.\/vectors\/([^"]+)"/;
  const bad = changed.filter(([, x, y]) => !literal.test(x) || y !== x.replace(literal, '"../../../../../vectors/$1"'));
  const out = bad.map(([i, x, y]) => `${module}:${i + 1} changed: ${JSON.stringify(x)} became ${JSON.stringify(y)}`);
  if (!bad.length && changed.length !== (permittedLiterals[module] ?? 0)) out.push(`${module}: ${changed.length} include_str! literals changed depth; ${permittedLiterals[module] ?? 0} are permitted`);
  return out;
}

// 1. Files.
export function checkFiles(base, head, baseLayout, headLayout) {
  const baseModules = baseLayout.sourceRoots.flatMap(r => files(base, r)).map(n => n.replace(/\.rs$/, '')).filter(m => m !== 'lib' && m !== 'wasm').sort();
  const headModules = headLayout.sourceRoots.flatMap(r => files(head, r).filter(n => n !== 'lib.rs').map(n => [r, n.replace(/\.rs$/, '')]));
  const out = [];
  const moved = new Set(headModules.filter(([r, m]) => headLayout.modules.includes(m) && headLayout.crateOf(m) !== 'facade' && `${r}/${m}.rs` === headLayout.sourcePath(m)).map(([, m]) => m));
  for (const [r, m] of headModules) if (!moved.has(m) && !(m === 'wasm' && headLayout.sourcePath('wasm') === `${r}/wasm.rs`)) out.push(`${r}/${m}.rs is at the head but is not a moved module file of the base`);
  for (const m of baseModules) {
    if (!moved.has(m)) { out.push(`${m}: the base file ${baseLayout.sourcePath(m)} has no file at the head`); continue; }
    out.push(...compareModuleFile(m, readFileSync(join(base, baseLayout.sourcePath(m))), readFileSync(join(head, headLayout.sourcePath(m)))));
  }
  for (const m of moved) if (!baseModules.includes(m)) out.push(`${m}: a module file at the head that the base does not have`);
  return { problems: out, count: baseModules.length };
}

// 3. The inventory.
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
const keyOf = row => JSON.stringify(stable(row));
const moduleOf = path => path.split('/').at(-1).replace(/\.rs$/, '');
export function expectedRows(baseInventory, headLayout) {
  const facadeRoot = headLayout.facadeRoot;
  const map = row => {
    const module = moduleOf(row.source);
    if (module === 'wasm') return { ...row, crate: headLayout.facadePackage, source: headLayout.sourcePath('wasm') };
    if (module !== 'lib') return { ...row, crate: headLayout.packageOf(module), source: headLayout.sourcePath(module) };
    if (row.definition === 'module') return { ...row, crate: headLayout.packageOf(row.symbol), source: headLayout.packageRoots[headLayout.packageOf(row.symbol)] };
    return { ...row, crate: headLayout.facadePackage, source: facadeRoot };
  };
  return { exports: baseInventory.exports.map(map), dependencies: baseInventory.dependencies.map(map) };
}
// A multiset difference by the whole row.
function difference(rows, minus) {
  const count = new Map();
  for (const r of minus) count.set(keyOf(r), (count.get(keyOf(r)) ?? 0) + 1);
  return rows.filter(r => { const k = keyOf(r); if (count.get(k)) { count.set(k, count.get(k) - 1); return false; } return true; });
}
// The facade root's module re-exports and each member root's use lines, read from the head roots.
export function rootLines(head, headLayout) {
  const facade = readFileSync(join(head, headLayout.facadeRoot), 'utf8');
  const reexports = [...facade.matchAll(/^pub use rhizomatic_(\w+)::(\w+);$/gm)].map(m => m[2]);
  const uses = {};
  for (const [pkg, path] of Object.entries(headLayout.packageRoots)) {
    if (pkg === headLayout.facadePackage) continue;
    const text = readFileSync(join(head, path), 'utf8');
    uses[pkg] = [...text.matchAll(/^use rhizomatic_\w+::\{?([^;}]*)\}?;$/gms)].flatMap(m => m[1].split(',').map(s => s.trim()).filter(Boolean).map(s => `crate::${s}`));
  }
  return { reexports, uses };
}
export function checkInventory(baseInventory, headInventory, headLayout, roots) {
  const out = [];
  const internals = headLayout.modules.filter(m => m.endsWith('_internal'));
  const expected = expectedRows(baseInventory, headLayout);
  const report = {};
  for (const kind of ['exports', 'dependencies']) {
    const lost = difference(expected[kind], headInventory[kind]);
    const added = difference(headInventory[kind], expected[kind]);
    for (const r of lost) out.push(`${kind}: the expected row ${keyOf(r)} is not at the head`);
    const forwarding = [], member = [];
    for (const r of added) {
      const fromFacade = r.source === headLayout.facadeRoot && r.crate === headLayout.facadePackage;
      const memberRoot = Object.entries(headLayout.packageRoots).find(([pkg, path]) => pkg !== headLayout.facadePackage && path === r.source)?.[0];
      if (kind === 'exports' && fromFacade && r.definition === 'reexport' && r.id === `rust:lib:${r.symbol}` && r.target === `crate::${r.symbol}` && roots.reexports.includes(r.symbol)) forwarding.push(r);
      else if (kind === 'dependencies' && fromFacade && r.form === 'syn-import' && r.target === `crate::${r.route}` && roots.reexports.includes(r.route)) forwarding.push(r);
      else if (kind === 'exports' && memberRoot === r.crate && r.definition === 'module' && internals.includes(r.symbol) && headLayout.packageOf(r.symbol) === r.crate) member.push(r);
      else if (kind === 'dependencies' && memberRoot === r.crate && r.sourceRegion === 'crate-root' && r.form === 'syn-import' && roots.uses[r.crate].includes(r.target)) member.push(r);
      else out.push(`${kind}: a head row that the move does not explain: ${keyOf(r)}`);
    }
    const rehomed = expected[kind].filter(r => r.source !== headLayout.facadeRoot && moduleOf(r.source) === 'lib').length;
    report[kind] = { base: baseInventory[kind].length, head: headInventory[kind].length, mapped: expected[kind].length - lost.length, rehomed, forwarding: forwarding.length, memberRoots: member.length };
    const symbols = forwarding.map(r => kind === 'exports' ? r.symbol : r.route).sort();
    if (symbols.join() !== [...roots.reexports].sort().join()) out.push(`${kind}: the forwarding rows of the facade (${symbols.length}) are not one per module re-export of its root (${roots.reexports.length})`);
    if (kind === 'dependencies') {
      const got = member.map(r => `${r.crate} ${r.target}`).sort().join('\n');
      const want = Object.entries(roots.uses).flatMap(([pkg, list]) => list.map(t => `${pkg} ${t}`)).sort().join('\n');
      if (got !== want) out.push('dependencies: the rows of the member roots are not one per item of their use lines');
    } else if (member.map(r => r.symbol).sort().join() !== [...internals].sort().join()) out.push('exports: the member roots add a module row other than one per internal module');
  }
  for (const r of baseInventory.exports.filter(r => moduleOf(r.source) === 'lib' && r.definition === 'module'))
    if (headLayout.crateOf(r.symbol) !== 'facade' && !roots.reexports.includes(r.symbol)) out.push(`the base facade module ${r.symbol} has no module re-export at the head`);
  return { problems: out, report };
}

// 5. Paths: the changed files under tests/, examples/ and tools/*.rs, and their changed lines.
export function checkPaths(base, head, baseLayout, headLayout) {
  const out = [];
  const walk = (dir, rel) => !existsSync(join(dir, rel)) ? [] : readdirSync(join(dir, rel), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(dir, `${rel}/${e.name}`) : [`${rel}/${e.name}`]);
  const set = dir => new Set([...walk(dir, `${rustDir}/tests`), ...walk(dir, `${rustDir}/examples`), ...files(dir, 'tools').map(n => `tools/${n}`)]);
  const a = set(base), b = set(head);
  const changed = [];
  for (const f of new Set([...a, ...b])) {
    if (!a.has(f) || !b.has(f)) { out.push(`${f}: ${a.has(f) ? 'removed' : 'added'}`); continue; }
    const x = readFileSync(join(base, f), 'utf8'), y = readFileSync(join(head, f), 'utf8');
    if (x === y) continue;
    changed.push(f);
    if (f === `${rustDir}/tests/support/rust_source.rs`) continue;
    const xs = x.split('\n'), ys = y.split('\n');
    const lines = xs.map((l, i) => [l, ys[i]]).filter(([l, m]) => l !== m);
    // A changed line is a `#[path]` literal that names the file of one module in each tree.
    const target = (line, layout) => {
      const m = /^#\[path = "([^"]+)"\]$/.exec(line);
      if (!m) return null;
      const at = posix.normalize(posix.join(`${rustDir}/tests`, m[1]));
      const module = at.split('/').at(-1).replace(/\.rs$/, '');
      return layout.modules.includes(module) && layout.sourcePath(module) === at ? module : null;
    };
    if (f !== `${rustDir}/tests/private_source.rs` || xs.length !== ys.length || lines.length !== 5 || lines.some(([l, m]) => !target(l, baseLayout) || target(l, baseLayout) !== target(m, headLayout)))
      out.push(`${f}: changed beyond the five #[path] literals and the constants of rust_source.rs`);
  }
  return { problems: out, changed };
}

// 7. The tests that ran: `test <name> ... ok` lines under each `Running`/`Doc-tests` header.
export function executedTests(log) {
  const out = [];
  let program = null;
  for (const line of log.split('\n')) {
    const running = /^\s*Running (unittests )?(\S+) \((?:.*\/)?([a-z_]+)-[0-9a-f]+(?:\.exe)?\)\s*$/.exec(line);
    const doc = /^\s*Doc-tests (\S+)/.exec(line);
    if (running) program = running[1] ? `unit ${running[3]}` : `${running[2]}`;
    else if (doc) program = `doc ${doc[1]}`;
    const t = /^test (.+?) \.\.\. (\w+)/.exec(line);
    if (t && program) out.push({ program, name: t[1], result: t[2] });
  }
  return out;
}
export function checkTestsThatRan(baseLog, headLog, headLayout) {
  const out = [];
  const base = executedTests(baseLog), head = executedTests(headLog);
  const facadeLib = headLayout.facadePackage.replaceAll('-', '_');
  const program = t => {
    if (!t.program.startsWith('unit ')) return t.program;
    const module = t.name.split('::')[0];
    return t.program === `unit ${facadeLib}` ? `unit ${headLayout.packageOf(module).replaceAll('-', '_')}` : t.program;
  };
  const key = t => `${t.program}\t${t.name}`;
  const want = base.map(t => ({ ...t, program: program(t) }));
  const a = new Set(want.map(key)), b = new Set(head.map(key));
  for (const k of a) if (!b.has(k)) out.push(`lost or renamed: ${k}`);
  for (const k of b) if (!a.has(k)) out.push(`new at the head: ${k}`);
  for (const t of [...base, ...head]) if (t.result !== 'ok' && t.result !== 'ignored') out.push(`${t.program} ${t.name}: ${t.result}`);
  const units = Object.fromEntries(['algebra', 'store', 'peer'].map(c => [c, head.filter(t => t.program === `unit ${headLayout.map.packages[c].replaceAll('-', '_')}`).length]));
  for (const [c, n] of Object.entries({ algebra: 2, store: 26, peer: 1 })) if (units[c] !== n) out.push(`${n} unit tests are required in ${c}; the head ran ${units[c]}`);
  const count = list => Object.entries(list.reduce((o, t) => ({ ...o, [t.program]: (o[t.program] ?? 0) + 1 }), {})).sort();
  return { problems: out, base: count(base), head: count(head), units };
}

// 7. The receipts that the tests print for the vector cases (the acceptance tools read them):
// with `--nocapture`, each line from its first receipt prefix to its end. Both runs give the same
// multiset of receipt lines, and the same number of prefixes anywhere in the output.
export const receiptPrefixes = ['command-case', 'materialization-case', 'materialization-native', 'memo-count', 'wrong-memo', 'routing'];
export function receipts(log) {
  // A receipt is one println!, so it runs whole to the end of its line. With parallel tests, the
  // harness may have written `test <name> ... ` or a result before it on the same line.
  const start = new RegExp(`(${receiptPrefixes.join('|')}):`);
  const lines = log.split('\n').flatMap(l => { const m = start.exec(l); return m ? [l.slice(m.index)] : []; }).sort();
  const anywhere = Object.fromEntries(receiptPrefixes.map(p => [p, log.split(`${p}:`).length - 1]));
  return { lines, anywhere };
}
export function checkReceipts(baseLog, headLog) {
  const a = receipts(baseLog), b = receipts(headLog);
  const out = [];
  if (a.lines.join('\n') !== b.lines.join('\n')) out.push(`the receipt lines differ: ${a.lines.length} at the base, ${b.lines.length} at the head`);
  for (const p of receiptPrefixes) if (a.anywhere[p] !== b.anywhere[p]) out.push(`${p}: ${a.anywhere[p]} at the base, ${b.anywhere[p]} at the head`);
  if (a.lines.length === 0) out.push('the base log has no receipt; run the tests with --nocapture');
  return { problems: out, count: b.lines.length, anywhere: b.anywhere };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const baseSpec = option('--base'), headSpec = option('--head');
    if (!baseSpec || !headSpec) throw Error('usage: --base <rev|dir> --head <rev|dir>');
    const base = tree(baseSpec, 'base'), head = tree(headSpec, 'head');
    const baseLayout = await layoutOf(base), headLayout = await layoutOf(head);

    const files1 = checkFiles(base, head, baseLayout, headLayout);
    files1.problems.forEach(refuse);
    console.log(`1. files: ${files1.count} module files of the base compared with the head; the permitted differences are ${Object.entries(permittedLiterals).map(([m, n]) => `${n} in ${m}.rs`).join(' and ')}; ${files1.problems.length} refusals.`);

    const facadeA = readFileSync(join(base, 'contracts/command/rust-facade.json')), facadeB = readFileSync(join(head, 'contracts/command/rust-facade.json'));
    if (!facadeA.equals(facadeB)) refuse('contracts/command/rust-facade.json differs between the base and the head');
    let regenerated = 'not run (pass --regenerate)';
    if (process.argv.includes('--regenerate')) {
      const live = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
      const want = existsSync(resolve(headSpec)) ? null : execFileSync('git', ['rev-parse', headSpec], { cwd: root, encoding: 'utf8' }).trim();
      if (want !== live) refuse(`--regenerate builds this checkout (${live}); the head must be that revision`);
      const dirty = execFileSync('git', ['status', '--porcelain', '--', rustDir, 'contracts/command', 'tools/package-boundary-scan.mjs'], { cwd: root, encoding: 'utf8' }).trim();
      if (dirty) refuse(`--regenerate needs a clean Rust tree: ${dirty}`);
      const boundaries = await import(pathToFileURL(join(root, 'tools/check-rust-command-boundaries.mjs')).href);
      const actual = await boundaries.generateRustInventory(await boundaries.buildRustInventoryGenerator());
      const bytes = JSON.stringify(boundaries.rustFacadeRecord(actual), null, 2) + '\n';
      regenerated = bytes === facadeB.toString('utf8') ? `the same bytes (${actual.facade.length} paths)` : 'DIFFERENT';
      if (bytes !== facadeB.toString('utf8')) refuse('the facade record regenerated at the head differs from the committed file');
    }
    console.log(`2. facade: rust-facade.json ${facadeA.equals(facadeB) ? 'is the same bytes' : 'DIFFERS'} at the base and the head (${JSON.parse(facadeB).paths.length} paths); regenerated at the head: ${regenerated}.`);

    const inventory = checkInventory(JSON.parse(readFileSync(join(base, 'contracts/command/rust-exports.json'))), JSON.parse(readFileSync(join(head, 'contracts/command/rust-exports.json'))), headLayout, rootLines(head, headLayout));
    inventory.problems.forEach(refuse);
    for (const [kind, r] of Object.entries(inventory.report))
      console.log(`3. inventory ${kind}: ${r.base} base rows, ${r.head} head rows; ${r.mapped} base rows found at the head through the map (${r.rehomed} of them module declarations that moved from the facade root to a member root); ${r.forwarding} forwarding rows of the facade root; ${r.memberRoots} rows of the member roots.`);
    console.log(`   ${inventory.problems.length} refusals.`);

    const paths = checkPaths(base, head, baseLayout, headLayout);
    paths.problems.forEach(refuse);
    console.log(`5. paths: changed under tests/, examples/ and tools/*.rs: ${paths.changed.join(', ') || 'none'}; ${paths.problems.length} refusals.`);

    if (option('--wasm')) {
      const { checkWasmArtifact } = await import(pathToFileURL(join(root, 'tools/check-rust-wasm-artifact.mjs')).href);
      const cases = JSON.parse(readFileSync(join(root, 'vectors/l0-delta/deltas.json'), 'utf8'));
      const wasm = await checkWasmArtifact(readFileSync(option('--wasm')), cases);
      wasm.forEach(refuse);
      console.log(`6. wasm: ${option('--wasm')} exports rhz_alloc, rhz_call and rhz_dealloc and answers ${cases.length} canonical-bytes cases; ${wasm.length} refusals.`);
    }

    if (option('--base-log') && option('--head-log')) {
      const ran = checkTestsThatRan(readFileSync(option('--base-log'), 'utf8'), readFileSync(option('--head-log'), 'utf8'), headLayout);
      ran.problems.forEach(refuse);
      console.log(`7. tests that ran: base ${ran.base.map(([p, n]) => `${p}=${n}`).join(', ')}`);
      console.log(`   head ${ran.head.map(([p, n]) => `${p}=${n}`).join(', ')}`);
      console.log(`   unit tests at the head: algebra ${ran.units.algebra}, store ${ran.units.store}, peer ${ran.units.peer}; ${ran.problems.length} refusals.`);
    }
    if (option('--base-receipts') && option('--head-receipts')) {
      const r = checkReceipts(readFileSync(option('--base-receipts'), 'utf8'), readFileSync(option('--head-receipts'), 'utf8'));
      r.problems.forEach(refuse);
      console.log(`7. receipts: ${r.count} receipt lines, the same multiset at the base and the head (${Object.entries(r.anywhere).map(([p, n]) => `${p} ${n}`).join(', ')}); ${r.problems.length} refusals.`);
    }
  } finally {
    if (scratch) rmSync(scratch, { recursive: true, force: true });
  }
  if (problems.length) {
    console.error(`REFUSED (${problems.length}):\n${problems.slice(0, 50).join('\n')}`);
    process.exit(1);
  }
  console.log('The move evidence holds.');
}
