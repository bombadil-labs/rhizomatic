#!/usr/bin/env node
// The WASM witness, as the docs tour loads it: instantiate a freshly built module, find the three
// exports of the hand-rolled ABI (`rhz_alloc`, `rhz_call`, `rhz_dealloc`) and the memory, and run
// every case of the canonical-bytes vector through the `canonical` operation. Each answer must
// give the vector's canonical CBOR hex and content address. SPEC-19 stage D §5: the workspace
// still builds the artifact that the facade's `wasm` module makes.
//   node tools/check-rust-wasm-artifact.mjs <module.wasm> [--vectors <deltas.json>]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');

export async function checkWasmArtifact(bytes, cases) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const { rhz_alloc: alloc, rhz_call: call, rhz_dealloc: dealloc, memory } = instance.exports;
  const missing = Object.entries({ rhz_alloc: alloc, rhz_call: call, rhz_dealloc: dealloc, memory }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return [`the module does not export ${missing.join(', ')}`];
  const request = (body) => {
    const input = new TextEncoder().encode(JSON.stringify(body));
    const at = alloc(input.length);
    new Uint8Array(memory.buffer, at, input.length).set(input);
    const packed = call(at, input.length);
    dealloc(at, input.length);
    const ptr = Number(packed >> 32n), len = Number(packed & 0xffffffffn);
    const out = new TextDecoder().decode(new Uint8Array(memory.buffer, ptr, len).slice());
    dealloc(ptr, len);
    return JSON.parse(out);
  };
  const problems = [];
  for (const c of cases) {
    const answer = request({ op: 'canonical', claims: c.claims });
    if (answer.ok?.hex !== c.canonicalCborHex || answer.ok?.id !== c.id) problems.push(`${c.name}: the module answered ${JSON.stringify(answer)}, the vector gives hex ${c.canonicalCborHex} and id ${c.id}`);
  }
  return problems;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const path = process.argv[2];
  if (!path) throw Error('usage: node tools/check-rust-wasm-artifact.mjs <module.wasm> [--vectors <deltas.json>]');
  const at = process.argv.indexOf('--vectors');
  const cases = JSON.parse(readFileSync(at === -1 ? resolve(root, 'vectors/l0-delta/deltas.json') : process.argv[at + 1], 'utf8'));
  const problems = await checkWasmArtifact(readFileSync(path), cases);
  if (cases.length === 0) problems.push('the vector has no case');
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`WASM witness ${path}: rhz_alloc, rhz_call and rhz_dealloc exported; ${cases.length} canonical-bytes cases give the vector's hex and id.`);
}
