// Runs a cyclic import graph through public resolveProgram in a fresh process with symbolic pin hashing.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const at = (path: string) => new URL(path, import.meta.url).href;
const RESOLVE = at("../../src/internal/program/resolve.ts");
const ASSERTION = at("../../src/internal/assertion.ts");
const FORWARD = at("./symbolic-assertion.ts");

let redirected = 0;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (context.parentURL === RESOLVE && resolved.url === ASSERTION) {
      redirected += 1;
      return { ...resolved, url: FORWARD, shortCircuit: true };
    }
    return resolved;
  },
});

const { resolveProgram } = await import("../../src/program.ts");
const { setSymbolicPins } = await import("./symbolic-assertion.ts");
const { ar, clean, hex, rec, tx, unhex } = await import("../hand.ts");
const { decl, opd, program } = await import("../policy-fixture.ts");
const { iface, imp, port } = await import("../calls-fixture.ts");
hooks.deregister();

assert.equal(redirected, 1, "redirected resolve.ts -> assertion.ts once");

const OK_T = ar("0d", rec(["ok", "00"]));
const LEAF_PARAMS = [decl.param("rows", "relation", OK_T)];
const LEAF_IFACE = (label: string) => iface(LEAF_PARAMS, [], [port(label, OK_T)]);
const leaf = (label: string, extra: { imports?: string[] } = {}) => clean(program({
  params: LEAF_PARAMS, ...(extra.imports === undefined ? {} : { imports: extra.imports }),
  outputs: [decl.out(label, OK_T, opd("rows"))],
}));
const rootOf = (imports: string[]) => clean(program({
  params: [decl.param("r", "relation", OK_T)], imports,
  outputs: [decl.out("keep", OK_T, opd("r"))],
}));

const pa = "aa".repeat(32);
const pb = "bb".repeat(32);
const pr = "cc".repeat(32);
const a = leaf("a", { imports: [imp("B", pb, LEAF_IFACE("b"))] });
const b = leaf("b", { imports: [imp("A", pa, LEAF_IFACE("a"))] });
const root = rootOf([imp("A", pa, LEAF_IFACE("a"))]);
const items = new Map([[pr, root], [pa, a], [pb, b]]);
setSymbolicPins(new Map([[root, unhex(pr)], [a, unhex(pa)], [b, unhex(pb)]]));

const lookup = (pin: Uint8Array) => {
  const h = items.get(hex(pin));
  return h === undefined ? [] : [unhex(h)];
};
const result = resolveProgram(unhex(pr), lookup);
setSymbolicPins(null);
assert.deepEqual(result, { ok: false, reason: "invalid-program", site: [["imports", 0], ["imports", 0], ["imports", 0]] });
process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
