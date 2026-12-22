import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import { decodeResult } from "../src/result.ts";
import {
  callInstruction, callParent, decodeInvocation, identityArgument, identityArguments, identityBytes, identityDigest, identityKind,
  identityLength, InvocationIdentity, invocationAt, invocationComponent, invocationComponents, invocationOutputs, invocationPin,
  invocationPublication, invocationRestriction, isInvocationIdentity,
} from "../src/invocation.ts";
import { decodeInvocationWith, INVOCATION_LIMITS, loweredInvocation, type InvocationLimits } from "../src/internal/invocation.ts";
import {
  ar, C_DIGEST, callHex, clean, D_PUBLISHED, E_DIGEST, E_PUBLISHED,
  hd, hex, int, pair, R_ARG, refOf, rootHex, rootItems, SPARSE_SPEC, tx, unhex, type Component, type RootSpec,
} from "./invocation-fixture.ts";

type Domain = "root" | "call";
const lim = (o: Partial<InvocationLimits>) => loweredInvocation({ ...INVOCATION_LIMITS, ...o });
const withLimits = (domain: Domain, h: string, limits: InvocationLimits, expected?: string) =>
  decodeInvocationWith(domain, unhex(h), expected === undefined ? undefined : unhex(expected), limits);
const outcome = (domain: Domain, h: string, limits: InvocationLimits = INVOCATION_LIMITS): string => {
  try {
    const d = withLimits(domain, h, limits);
    return d.ok ? "decodes" : d.reason;
  } catch (error) {
    if (error instanceof ExecutionLimit) return "limit";
    throw error;
  }
};
/** The ExecutionLimit message, to tell which ceiling was crossed. */
const crossing = (domain: Domain, h: string, limits: InvocationLimits): string => {
  try {
    withLimits(domain, h, limits);
  } catch (error) {
    if (error instanceof ExecutionLimit) return error.message;
    throw error;
  }
  return "no crossing";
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
    // The item and then its digest in one shared buffer; the digest overlaps nothing else.
    const sab = new SharedArrayBuffer(item.length + 32);
    const both = new Uint8Array(sab);
    both.set(item, 0);
    both.set(unhex(E_DIGEST), item.length);
    const r2 = identity("root", new Uint8Array(sab, 0, item.length), new Uint8Array(sab, item.length, 32));
    both.fill(0xff);
    assert.equal(hex(identityBytes(r2)), E);
    assert.equal(hex(identityDigest(r2)), E_DIGEST);
    assert.deepEqual(invocationRestriction(r2, 0).retained[0], { parent: 1n, name: "C", boundary: unhex("03"), cutoffs: [[1n, -1n, false]] });
    // A digest inside the input buffer: the last 32 octets of a larger view, overlapping the input.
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
    // A checked Value can be shared: the same object each time, and frozen.
    const call = identity("call", D_PUBLISHED);
    assert.equal(identityArgument(call, 0), identityArgument(call, 0));
    assert.ok(Object.isFrozen(identityArgument(call, 0)));
    const parent = callParent(call);
    parent.fill(0);
    assert.equal(hex(callParent(call)), C_DIGEST);
  });

  test("TypeError for misuse: domain, input, digest length, detached views", () => {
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
    // Host arguments come before the octet ceiling: a bad digest on an oversized input is TypeError.
    assert.throws(() => withLimits("root", E, lim({ octets: 10 }), "00"), TypeError);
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
    // Root accessors on a call, call accessors on a root.
    assert.throws(() => invocationPin(call), TypeError);
    assert.throws(() => invocationOutputs(call), TypeError);
    assert.throws(() => invocationAt(call), TypeError);
    assert.throws(() => callParent(root), TypeError);
    assert.throws(() => callInstruction(root), TypeError);
    // Positions.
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

describe("each private ceiling, fitted and crossed", () => {
  test("octets: the whole item, checked on the true extent before any copy", () => {
    const n = E.length / 2;
    assert.equal(outcome("root", E, lim({ octets: n })), "decodes");
    assert.equal(outcome("root", E, lim({ octets: n - 1 })), "limit");
    assert.throws(() => decodeInvocationWith("root", new Uint8Array(INVOCATION_LIMITS.octets + 1), undefined, INVOCATION_LIMITS), ExecutionLimit);
    assert.throws(() => loweredInvocation({ ...INVOCATION_LIMITS, octets: INVOCATION_LIMITS.octets + 1 }), TypeError);
  });

  test("arguments, selections, publications, slots, components, restrictions, retained, cutoffs", () => {
    const words: Record<string, string> = {
      arguments: "allowance of arguments", selections: "allowance of selections", publications: "allowance of publications",
      slots: "allowance of slots", components: "allowance of component appearances", restrictions: "allowance of restrictions",
      retained: "allowance of retained entries", cutoffs: "allowance of cutoffs", pathOrdinals: "allowance of path ordinals",
    };
    const cases: [keyof InvocationLimits, (n: number) => string][] = [
      ["arguments", (n) => rootHex({ ...BASE, args: range(n).map(() => R_ARG) })],
      ["selections", (n) => rootHex({ ...BASE, outputs: range(Math.max(1, n - 2)), candidates: range(n - Math.max(1, n - 2)).map((i) => 1000 + i) })],
      ["publications", (n) => rootHex({ ...BASE, publications: range(n).map((i) => [[i], refOf(1)] as const) })],
      ["slots", (n) => rootHex({ ...BASE, slots: range(n).map(() => [comp("A")]) })],
      ["components", (n) => rootHex({ ...BASE, slots: [[comp("A")], range(n - 1).map((i) => comp(`c${i}`))] })],
      ["restrictions", (n) => rootHex({ ...BASE, restrictions: range(n).map((i) => [[i], 0, [[0]]] as const) })],
      ["retained", (n) => rootHex({ ...BASE, restrictions: [[[0], 0, [[0]]], [[1], 0, range(n - 1).map((i) => [i] as const)]] })],
      ["cutoffs", (n) => rootHex({ ...BASE, slots: [[comp("A", [[0, 0, false]])]], restrictions: [[[0], 0, [[0, "N", "02", range(n - 1).map((i) => [1, i, false] as const)]]]] })],
      ["pathOrdinals", (n) => rootHex({ ...BASE, publications: [[[0, 0], refOf(1)]], restrictions: [[range(n - 2).map(() => 0), 0, [[0]]]] })],
    ];
    for (const [key, make] of cases) {
      for (const k of [3, 5]) {
        assert.equal(outcome("root", make(k), lim({ [key]: k })), "decodes", `${key} fits at ${k}`);
        // The crossing is in the later list wherever the case spans two.
        assert.equal(outcome("root", make(k + 1), lim({ [key]: k })), "limit", `${key} crosses at ${k + 1}`);
        assert.ok(crossing("root", make(k + 1), lim({ [key]: k })).includes(words[key]!), key);
      }
    }
  });

  test("a crossing count stops before any entry is read, even a malformed one", () => {
    const h = rootHex({ ...BASE, publications: [[[0, 0, 0], refOf(1)], [[0, 0, -1], refOf(2)]] });
    assert.equal(outcome("root", h, lim({ pathOrdinals: 5 })), "limit");
    assert.equal(outcome("root", h, lim({ pathOrdinals: 6 })), "invalid-invocation");
    // A fault before the crossing decides: an earlier repeated output, then too many restrictions.
    const early = rootHex({ ...BASE, outputs: [1, 1], restrictions: range(4).map((i) => [[i], 0, [[0]]] as const) });
    assert.equal(outcome("root", early, lim({ restrictions: 3 })), "invalid-invocation");
  });

  test("an excess sequence count wins over a malformed first entry", () => {
    const malformed = ar("f6");
    const cases: [keyof InvocationLimits, number, string][] = [
      ["publications", 4, malformed],
      ["arguments", 5, malformed],
      ["selections", 6, malformed],
      ["slots", 11, malformed],
      ["components", 11, ar(malformed)],
      ["cutoffs", 11, ar(ar(ar(tx("A"), "4153", "4101", malformed, ar("4154", "4101"))))],
      ["retained", 12, ar(ar(ar("00"), "00", malformed))],
    ];
    for (const [key, field, value] of cases) {
      const fields = rootItems(BASE);
      fields[field] = value;
      assert.equal(outcome("root", ar(...fields), lim({ [key]: 0 })), "limit", key);
      assert.equal(outcome("root", ar(...fields), lim({ [key]: 1 })), "invalid-invocation", key);
    }
  });

  test("a path limit under a wrong profile is unsupported, after truncation invalid-encoding", () => {
    const h = rootHex({ ...BASE, publications: [[range(6), refOf(1)]] });
    assert.equal(outcome("root", h, lim({ pathOrdinals: 5 })), "limit");
    assert.equal(outcome("root", h.replace(tx("preview.1"), tx("preview.0")), lim({ pathOrdinals: 5 })), "unsupported");
    assert.equal(outcome("root", h.replace(/^(8d757268697a6f6d617469632e696e766f636174696f6e)02/, "$103"), lim({ pathOrdinals: 5 })), "unsupported");
    assert.equal(outcome("root", h.slice(0, -2), lim({ pathOrdinals: 5 })), "invalid-encoding");
  });

  test("level \"Replay\" with 1,025 restrictions is invalid; \"replay\" stops before reading one", () => {
    const rs = range(1025).map((i) => [[i], 0, [[0]]] as const);
    const bad = rootHex({ ...BASE, level: "Replay" as never, restrictions: rs });
    assert.equal(outcome("root", bad), "invalid-invocation");
    assert.equal(outcome("root", rootHex({ ...BASE, level: "replay", restrictions: rs }), INVOCATION_LIMITS), "limit");
    assert.equal(outcome("root", rootHex({ ...BASE, level: "replay", restrictions: rs.slice(0, 1024) })), "decodes");
  });

  test("128 type levels fit and 129 stop", () => {
    // Each List adds one level to Bool. The outer List is empty in both cases.
    for (const levels of [128, 129]) {
      const arg = pair("820c".repeat(levels - 1) + "00", "80");
      const item = callHex(C_DIGEST, 0, [arg]);
      assert.equal(outcome("call", item, INVOCATION_LIMITS), levels === 128 ? "decodes" : "limit");
    }
  });

  test("65,533 Bools are 65,536 nodes per pair; the first excess stops", () => {
    // List(Bool): 2 type nodes, 1 list node and one node per Bool.
    const bools = (n: number) => pair(ar("0c", "00"), hd(4, n) + "f5".repeat(n));
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [bools(65_533)]), INVOCATION_LIMITS), "decodes");
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [bools(65_534)])), "limit");
  });

  test("four full Lists fill 262,144 nodes; a fifth faulty pair is invalid, a fifth valid pair crosses", () => {
    const full = pair(ar("0c", "00"), hd(4, 65_533) + "f4".repeat(65_533));
    const four = [full, full, full, full];
    assert.equal(outcome("call", callHex(C_DIGEST, 0, four)), "decodes");
    // [1,[2,4]] is unreduced: the pair is read and refused before its nodes are added.
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [...four, pair("01", ar("02", "04"))])), "invalid-invocation");
    // [1,[1,2]] is two nodes: it crosses before the malformed sixth pair is read.
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [...four, pair("01", ar("01", "02")), ar("00", "f5", "f5")]), INVOCATION_LIMITS), "limit");
    // The same nodes as a root's arguments.
    assert.equal(outcome("root", rootHex({ ...BASE, args: [...four, pair("01", ar("01", "02"))] })), "limit");
    assert.equal(outcome("root", rootHex({ ...BASE, args: four }), lim({ argumentNodes: 262_143 })), "limit");
  });

  test("heavy fraction: twice in one item crosses, once in each of two items fits", () => {
    // 2^8184 / (2^8184 + 1): 1,024 octets each, one reduction check costs 1,024 × 1,024 units.
    const big = 1n << 8184n;
    const heavy = pair("01", ar(int(big), int(big + 1n)));
    assert.equal(1024 * 1024, FRACTION_BUDGET);
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [heavy, heavy]), INVOCATION_LIMITS), "limit");
    assert.equal(outcome("call", callHex(C_DIGEST, 0, [heavy]), INVOCATION_LIMITS), "decodes");
    assert.equal(outcome("root", rootHex({ ...BASE, args: [heavy] }), INVOCATION_LIMITS), "decodes");
  });

  test("component appearances count each repeat; cutoffs and path ordinals aggregate across lists", () => {
    const twice = rootHex({ ...BASE, slots: [[comp("A")], [comp("A")]] });
    assert.equal(outcome("root", twice, lim({ components: 2 })), "decodes");
    assert.equal(outcome("root", twice, lim({ components: 1 })), "limit");
    // Cutoffs: 2 in A, 2 in its repeat and 2 in a narrowing: 6 in all.
    const cuts: Component[3] = [[0, 0, false], [1, 0, false]];
    const h = rootHex({ ...BASE, slots: [[comp("A", cuts)], [comp("A", cuts)]], restrictions: [[[0], 0, [[0, "N", "02", cuts]]]] });
    assert.equal(outcome("root", h, lim({ cutoffs: 6 })), "decodes");
    assert.equal(outcome("root", h, lim({ cutoffs: 5 })), "limit");
    assert.equal(outcome("root", h, lim({ cutoffs: 3 })), "limit");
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
