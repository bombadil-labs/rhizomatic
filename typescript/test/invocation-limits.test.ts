import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  callInstruction, callParent, decodeInvocation, identityArgument, identityArguments, identityBytes, identityDigest, identityKind,
  identityLength, InvocationIdentity, invocationAt, invocationComponent, invocationComponents, invocationOutputs, invocationPin,
  invocationPublication, invocationRestriction, isInvocationIdentity,
} from "../src/invocation.ts";
import { DEFAULT_LIMITS, type Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { decodeResult } from "../src/result.ts";
import {
  ar, C_DIGEST, callHex, clean, D_PUBLISHED, E_DIGEST, E_PUBLISHED,
  hd, hex, int, pair, R_ARG, refOf, rootHex, SPARSE_SPEC, tx, unhex, type Component, type RootSpec,
} from "./invocation-fixture.ts";

type Domain = "root" | "call";
const withLimits = (domain: Domain, h: string, limits?: Limits, expected?: string) =>
  decodeInvocation(domain, unhex(h), expected === undefined ? undefined : unhex(expected), limits);
const outcome = (domain: Domain, h: string, limits?: Limits): string => {
  try {
    const d = withLimits(domain, h, limits);
    return d.ok ? "decodes" : d.reason;
  } catch (error) {
    if (error instanceof ExecutionLimit) return "limit";
    throw error;
  }
};
const identity = (domain: Domain, h: string | Uint8Array, expected?: Uint8Array): InvocationIdentity => {
  const d = decodeInvocation(domain, typeof h === "string" ? unhex(h) : h, expected);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.identity;
};
const E = clean(E_PUBLISHED);

describe("host arguments and ownership", () => {
  test("offset, shadowed, subclassed and shared views: the identity owns one snapshot", () => {
    const item = unhex(E);
    const slab = Buffer.alloc(item.length + 64, 0xa5);
    slab.set(item, 20);
    const r1 = identity("root", slab.subarray(20, 20 + item.length));
    slab.fill(0);
    assert.equal(hex(identityBytes(r1)), E);
    assert.deepEqual(invocationComponent(r1, 0, 0).source, unhex("53"));
    const shadow = unhex(E);
    Object.defineProperty(shadow, "length", { value: 3 });
    Object.defineProperty(shadow, "byteOffset", { value: 7 });
    Object.defineProperty(shadow, "buffer", { value: new ArrayBuffer(2) });
    assert.equal(hex(identityBytes(identity("root", shadow))), E);
    class Sly extends Uint8Array {
      override get length(): number { throw new Error("a caller getter ran"); }
    }
    assert.equal(hex(identityBytes(identity("root", new Sly(unhex(E))))), E);
    const sab = new SharedArrayBuffer(item.length + 32);
    const both = new Uint8Array(sab);
    both.set(item, 0);
    both.set(unhex(E_DIGEST), item.length);
    const r2 = identity("root", new Uint8Array(sab, 0, item.length), new Uint8Array(sab, item.length, 32));
    both.fill(0xff);
    assert.equal(hex(identityBytes(r2)), E);
    assert.equal(hex(identityDigest(r2)), E_DIGEST);
    assert.deepEqual(invocationRestriction(r2, 0).retained[0], { parent: 1n, name: "C", boundary: unhex("03"), cutoffs: [[1n, -1n, false]] });
    const buf = new Uint8Array(item.length + 32);
    buf.set(item, 0);
    buf.set(unhex(E_DIGEST), item.length);
    assert.ok(decodeInvocation("root", buf.subarray(0, item.length), buf.subarray(item.length)).ok);
    const overlap = decodeInvocation("root", buf.subarray(0, item.length), buf.subarray(item.length - 32, item.length));
    assert.deepEqual(overlap, { ok: false, reason: "address-mismatch" });
  });

  test("every inspection is a fresh copy; mutating one changes nothing else", () => {
    const r = identity("root", rootHex(SPARSE_SPEC));
    const bytes = identityBytes(r);
    bytes.fill(0);
    assert.notEqual(hex(identityBytes(r)), hex(bytes));
    const digest = identityDigest(r);
    digest[0] = digest[0]! ^ 1;
    assert.notEqual(identityDigest(r)[0], digest[0]);
    const pin = invocationPin(r);
    pin[0] = 9;
    assert.equal(invocationPin(r)[0], 0);
    const p = invocationPublication(r, 3);
    p.importPath.push(99n);
    p.importPath[0] = 7n;
    p.ref.fill(0xee);
    assert.deepEqual(invocationPublication(r, 3), { importPath: [0n, 1n, 1n << 53n], ref: unhex(refOf(3)) });
    const outs = invocationOutputs(r);
    outs.pop();
    assert.equal(invocationOutputs(r).length, 4);
    const c = invocationComponent(r, 0, 1);
    c.cutoffs.pop();
    c.source.fill(0);
    c.boundary.fill(0);
    c.trust.authority.fill(0);
    c.trust.choice.fill(0);
    assert.deepEqual(invocationComponent(r, 0, 1).boundary, unhex("01"));
    assert.deepEqual(invocationComponent(r, 0, 1).trust.authority, unhex("54"));
    assert.equal(invocationComponent(r, 0, 1).cutoffs.length, 7);
    assert.deepEqual(invocationComponent(r, 0, 1).source, unhex("41"));
    assert.deepEqual(invocationComponent(r, 0, 1).trust.choice, unhex("01"));
    const rs = invocationRestriction(r, 0);
    rs.callPath.push(5n);
    rs.retained.pop();
    const narrowed = rs.retained[1]!;
    assert.ok("boundary" in narrowed);
    narrowed.boundary.fill(0);
    const again = invocationRestriction(r, 0).retained[1]!;
    assert.ok("boundary" in again);
    assert.deepEqual(again.boundary, unhex("02"));
    assert.deepEqual(invocationRestriction(r, 0).callPath, [0n]);
    assert.equal(invocationRestriction(r, 0).retained.length, 3);
    const call = identity("call", D_PUBLISHED);
    assert.equal(identityArgument(call, 0), identityArgument(call, 0));
    assert.ok(Object.isFrozen(identityArgument(call, 0)));
    const parent = callParent(call);
    parent.fill(0);
    assert.equal(hex(callParent(call)), C_DIGEST);
  });

  test("TypeError for misuse: domain, input, digest length, detached views, invalid limits", () => {
    const item = unhex(E);
    for (const domain of ["Root", "invocation", "", undefined, null, 0]) {
      assert.throws(() => decodeInvocation(domain as never, item), TypeError);
    }
    for (const bad of [null, "8d", [0x8d], new Uint16Array(4), new DataView(new ArrayBuffer(2)), item.buffer]) {
      assert.throws(() => decodeInvocation("root", bad as never), TypeError);
    }
    for (const n of [0, 31, 33, 64]) assert.throws(() => decodeInvocation("root", item, new Uint8Array(n)), TypeError);
    assert.throws(() => decodeInvocation("root", item, "00".repeat(32) as never), TypeError);
    const detached = unhex(E);
    structuredClone(detached.buffer, { transfer: [detached.buffer as ArrayBuffer] });
    assert.throws(() => decodeInvocation("root", detached), TypeError);
    const digest = unhex(E_DIGEST);
    structuredClone(digest.buffer, { transfer: [digest.buffer as ArrayBuffer] });
    assert.throws(() => decodeInvocation("root", item, digest), TypeError);
    assert.throws(() => withLimits("root", E, { itemOctets: 10 }, "00"), TypeError);
    assert.throws(() => decodeInvocation("root", item, undefined, { itemOctets: -1 }), TypeError);
  });

  test("forged and proxied handles, the wrong kind of handle, wrong accessors and bad positions", () => {
    const root = identity("root", E);
    const call = identity("call", D_PUBLISHED);
    const forged = Object.create(InvocationIdentity.prototype) as InvocationIdentity;
    const proxied = new Proxy(root, {});
    const result = decodeResult(unhex(ar(tx("rhizomatic.result"), "02", tx("preview.1"), tx("refusal"), tx("unsupported"), "80")));
    assert.ok(result.ok);
    const other = result.result;
    for (const h of [forged, proxied, other, {}, null, E]) {
      assert.equal(isInvocationIdentity(h), false);
      assert.throws(() => identityKind(h as never), TypeError);
      assert.throws(() => identityBytes(h as never), TypeError);
      assert.throws(() => invocationPin(h as never), TypeError);
      assert.throws(() => callParent(h as never), TypeError);
    }
    assert.ok(isInvocationIdentity(root) && isInvocationIdentity(call));
    assert.throws(() => new (InvocationIdentity as unknown as new (...a: unknown[]) => unknown)(Symbol("x"), {}), TypeError);
    assert.throws(() => invocationPin(call), TypeError);
    assert.throws(() => invocationOutputs(call), TypeError);
    assert.throws(() => invocationAt(call), TypeError);
    assert.throws(() => callParent(root), TypeError);
    assert.throws(() => callInstruction(root), TypeError);
    for (const i of [-1, 1, 0.5, Number.NaN, "0", 2 ** 53, Infinity]) {
      assert.throws(() => identityArgument(root, i as never), RangeError);
      assert.throws(() => invocationComponents(root, i === 1 ? 1 : (i as never)), RangeError);
    }
    assert.throws(() => invocationComponent(root, 0, 2), RangeError);
    assert.throws(() => invocationRestriction(root, 1), RangeError);
    assert.throws(() => invocationPublication(root, 0), RangeError);
    assert.equal(identityArguments(call), 1);
    assert.equal(identityLength(call), 80);
  });
});

const BASE: RootSpec = { pin: "00".repeat(32), publications: [], args: [], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [] };
const comp = (name: string, cutoffs: Component[3] = []): Component => [name, "53", "01", cutoffs, ["54", "01"]];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("invocation decode hazards stop when lowered and pass by default", () => {
  test("itemOctets: checked on the true extent before copying", () => {
    const n = E.length / 2;
    assert.equal(outcome("root", E, { itemOctets: n }), "decodes");
    assert.equal(outcome("root", E, { itemOctets: n - 1 }), "limit");
    assert.throws(() => decodeInvocation("root", new Uint8Array(DEFAULT_LIMITS.itemOctets + 1)), ExecutionLimit);
  });

  test("steps stops structural lists when lowered; default passes", () => {
    const cases: string[] = [
      rootHex({ ...BASE, args: range(6).map(() => R_ARG) }),
      rootHex({ ...BASE, outputs: range(4), candidates: [1000, 1001] }),
      rootHex({ ...BASE, publications: range(6).map((i) => [[i], refOf(1)] as const) }),
      rootHex({ ...BASE, slots: range(6).map(() => [comp("A")]) }),
      rootHex({ ...BASE, restrictions: range(6).map((i) => [[i], 0, [[0]]] as const) }),
      rootHex({ ...BASE, slots: [[comp("A", [[0, 0, false], [1, 0, false]])]], restrictions: [[[0], 0, [[0, "N", "02", [[1, 0, false], [1, 1, false]]]]]] }),
    ];
    for (const h of cases) {
      assert.equal(outcome("root", h), "decodes");
      assert.equal(outcome("root", h, { steps: 3 }), "limit");
    }
  });

  test("framing, profile and earlier semantic faults still decide before limits", () => {
    const early = rootHex({ ...BASE, outputs: [1, 1], restrictions: range(4).map((i) => [[i], 0, [[0]]] as const) });
    assert.equal(outcome("root", early, { steps: 100 }), "invalid-invocation");
    const h = rootHex({ ...BASE, publications: [[range(6), refOf(1)]] });
    assert.equal(outcome("root", h, { steps: 3 }), "limit");
    assert.equal(outcome("root", h.replace(tx("preview.1"), tx("preview.0")), { steps: 3 }), "unsupported");
    assert.equal(outcome("root", h.replace(/^(8d757268697a6f6d617469632e696e766f636174696f6e)02/, "$103"), { steps: 3 }), "unsupported");
    assert.equal(outcome("root", h.slice(0, -2), { steps: 3 }), "invalid-encoding");
    const badLevel = rootHex({ ...BASE, level: "Replay" as never, restrictions: range(4).map((i) => [[i], 0, [[0]]] as const) });
    assert.equal(outcome("root", badLevel, { steps: 100 }), "invalid-invocation");
  });

  test("depth: 128 type levels fit and 129 stop", () => {
    for (const levels of [128, 129]) {
      const arg = pair("820c".repeat(levels - 1) + "00", "80");
      const item = callHex(C_DIGEST, 0, [arg]);
      assert.equal(outcome("call", item), levels === 128 ? "decodes" : "limit");
    }
  });

  test("valueNodes and runNodes stop when lowered; unreduced pairs stay invalid-invocation", () => {
    const bools = (n: number) => pair(ar("0c", "00"), hd(4, n) + "f5".repeat(n));
    const single = callHex(C_DIGEST, 0, [bools(20)]);
    assert.equal(outcome("call", single), "decodes");
    assert.equal(outcome("call", single, { valueNodes: 15 }), "limit");
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [bools(10), bools(10)]), { runNodes: 20 }), "limit");
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [pair("01", ar("02", "04"))])), "invalid-invocation");
  });

  test("arithmetic stops on heavy fractions when lowered and passes by default", () => {
    const big = 1n << 1024n;
    const heavy = pair("01", ar(int(big), int(big + 1n)));
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [heavy, heavy])), "decodes");
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [heavy, heavy]), { arithmetic: 10_000 }), "limit");
    assert.equal(outcome("root", rootHex({ ...BASE, args: [heavy] })), "decodes");
  });
});

describe("name index structure", () => {
  test("splitting a name at a shorter prefix preserves both terminals and all descendants", () => {
    const names = ["abcé", "abcê", "abc", "", "a", "ab", "abd", "abcd"];
    const slot = names.map((x) => comp(x));
    identity("root", rootHex({ ...BASE, slots: [slot, [...slot].reverse()] }));
    for (const name of names) {
      assert.equal(outcome("root", rootHex({ ...BASE, slots: [[...slot, comp(name)]] })), "invalid-invocation");
      const retained = [...names, name].map((x, i) => [i, x, "02", []] as const);
      assert.equal(outcome("root", rootHex({ ...BASE, restrictions: [[[0], 0, retained]] })), "invalid-invocation");
    }
  });
});
