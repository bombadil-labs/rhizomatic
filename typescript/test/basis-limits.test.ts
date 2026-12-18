// Slice 4.9 (docs/alg2/4-9-basis-reader.md), evidence 5: host arguments, ownership, sealed handles
// and meters, then each private ceiling fitted and crossed, the shared allowances crossed in later
// lists, the competing faults at an aggregate crossing, one fraction budget across all embedded
// pairs, and linear counts. Items come from the hand encoder of ./basis-fixture.ts. Each node,
// fraction and count below is worked out in the comment beside its assertion before the witness
// runs: a pair costs its type nodes plus its payload nodes, each container and scalar one node.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import * as invocation from "../src/internal/invocation.ts";
import * as internal from "../src/internal/basis.ts";
import { BASIS_LIMITS, decodeBasisWith, loweredBasis, type BasisLimits } from "../src/internal/basis.ts";
import {
  basisArgument, basisBytes, basisComponent, basisDigest, basisField, basisLength, basisPin, basisPublication, basisRequest,
  basisRestriction, BasisItem, BasisWork, decodeBasis, isBasis, projectBasis, sameBasis,
} from "../src/basis.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import { decodeResult, resultBytes } from "../src/result.ts";
import {
  ar, basisHex, basisItems, bs, candidatesOf, clean, entry, hd, hex, int, J, K, K_PUB, NULL, pair, PUBLISHED, rec, S_SPEC, WIDE_SPEC,
  tx, unhex, type BasisSpec, type Component4, type Issuer,
} from "./basis-fixture.ts";
import { ALL_KEY, ALL_KEY_T, HEADER_T, INCOMING_T, incomingKey, POINTER_T, tg } from "./hand.ts";

const S = basisHex(S_SPEC);
const lim = (o: Partial<BasisLimits>) => loweredBasis({ ...BASIS_LIMITS, ...o });
const run = (h: string, limits: BasisLimits = BASIS_LIMITS, meter = new BasisWork()): string => {
  try {
    const d = decodeBasisWith(unhex(h), undefined, meter, limits);
    return d.ok ? "decodes" : d.reason;
  } catch (error) {
    if (error instanceof ExecutionLimit) return "limit";
    throw error;
  }
};
const message = (h: string, limits: BasisLimits): string => {
  try {
    decodeBasisWith(unhex(h), undefined, new BasisWork(), limits);
  } catch (error) {
    if (error instanceof ExecutionLimit) return error.message;
    throw error;
  }
  return "no crossing";
};
const item = (h: string | Uint8Array, expected?: Uint8Array, meter?: BasisWork) => {
  const d = decodeBasis(typeof h === "string" ? unhex(h) : h, expected, meter);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.basis;
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const key32 = (i: number) => i.toString(16).padStart(64, "0");

// ---------------------------------------------------------------------------------------------

describe("host arguments, ownership and handles", () => {
  test("offset, shadowed, subclassed, overlapping and shared views: the item owns one snapshot", () => {
    const bytes = unhex(S);
    const slab = Buffer.alloc(bytes.length + 64, 0xa5);
    slab.set(bytes, 20);
    const b1 = item(slab.subarray(20, 20 + bytes.length));
    slab.fill(0);
    assert.equal(hex(basisBytes(b1)), S);
    const shadow = unhex(S);
    Object.defineProperty(shadow, "length", { value: 3 });
    Object.defineProperty(shadow, "byteOffset", { value: 7 });
    Object.defineProperty(shadow, "buffer", { value: new ArrayBuffer(2) });
    assert.equal(hex(basisBytes(item(shadow))), S);
    class Sly extends Uint8Array {
      override get length(): number { throw new Error("a caller getter ran"); }
    }
    assert.equal(hex(basisBytes(item(new Sly(unhex(S))))), S);
    // The digest overlapping the input's last 32 octets, in one shared buffer.
    const sab = new SharedArrayBuffer(bytes.length + 32);
    const both = new Uint8Array(sab);
    both.set(bytes, 0);
    both.set(unhex(PUBLISHED.s.digest), bytes.length);
    const b2 = item(new Uint8Array(sab, 0, bytes.length), new Uint8Array(sab, bytes.length, 32));
    both.fill(0xff);
    assert.equal(hex(basisBytes(b2)), S);
    assert.equal(hex(basisDigest(b2)), PUBLISHED.s.digest);
    // The digest as a view inside the input itself: compared against the item's own octets.
    const inside = new Uint8Array(bytes.length);
    inside.set(bytes);
    assert.deepEqual(decodeBasis(inside, inside.subarray(0, 32)), { ok: false, reason: "address-mismatch" });
  });

  test("detached views, non-views, bad digests and forged or proxied meters throw TypeError", () => {
    const buf = new ArrayBuffer(unhex(S).length);
    new Uint8Array(buf).set(unhex(S));
    const view = new Uint8Array(buf);
    buf.transfer();
    assert.throws(() => decodeBasis(view), TypeError);
    assert.throws(() => decodeBasis(unhex(S), view), TypeError);
    assert.throws(() => decodeBasis([1, 2] as unknown as Uint8Array), TypeError);
    assert.throws(() => decodeBasis(new DataView(new ArrayBuffer(4)) as unknown as Uint8Array), TypeError);
    for (const n of [0, 31, 33]) assert.throws(() => decodeBasis(unhex(S), new Uint8Array(n)), TypeError);
    const m = new BasisWork();
    for (const bad of [{}, Object.create(BasisWork.prototype), new Proxy(m, {}), null]) {
      assert.throws(() => decodeBasis(unhex(S), undefined, bad as BasisWork), TypeError);
    }
    // Host arguments are checked before any count: a forged meter on an oversized input.
    assert.equal(m.items, 0);
    assert.throws(() => decodeBasisWith(new Uint8Array(17_000_000), undefined, {}, BASIS_LIMITS), TypeError);
    assert.throws(() => decodeBasisWith(unhex(S), undefined, m, { ...BASIS_LIMITS, requests: 2_000 }), TypeError);
    assert.throws(() => loweredBasis({ ...BASIS_LIMITS, octets: -1 }), TypeError);
  });

  test("the octet ceiling is checked on the true extent before copying", () => {
    const m = new BasisWork();
    assert.throws(() => decodeBasis(new Uint8Array(16_777_217), undefined, m), ExecutionLimit);
    assert.deepEqual([m.items, m.inputOctets, m.copiedOctets], [1, 0, 0]);
    assert.equal(run(S, lim({ octets: 376 })), "decodes");
    assert.equal(run(S, lim({ octets: 375 })), "limit");
  });

  test("forged and proxied handles, wrong records, bad positions, fresh copies and repeated use", () => {
    const b = item(S);
    for (const forged of [{}, Object.create(BasisItem.prototype), new Proxy(b, {}), null]) {
      assert.equal(isBasis(forged), false);
      assert.throws(() => basisBytes(forged as BasisItem), TypeError);
      assert.throws(() => projectBasis(forged as BasisItem, "answer"), TypeError);
      assert.throws(() => sameBasis(forged as BasisItem, b), TypeError);
    }
    assert.throws(() => new (BasisItem as unknown as new (...a: unknown[]) => BasisItem)(Symbol("basis item"), {}), TypeError);
    assert.throws(() => Reflect.construct(BasisItem, [undefined, {}]), TypeError);
    assert.throws(() => basisField(b, "answer" as "outputs", 0), TypeError);
    assert.throws(() => projectBasis(b, "basis" as "answer"), TypeError);
    for (const bad of [-1, 1, 0.5, NaN, "0" as unknown as number, 2 ** 53]) {
      assert.throws(() => basisRequest(b, bad), RangeError);
      assert.throws(() => basisArgument(b, bad), RangeError);
    }
    assert.throws(() => basisComponent(b, 0, 1), RangeError);
    assert.throws(() => basisComponent(b, 1, 0), RangeError);
    assert.throws(() => basisPublication(b, 0), RangeError);
    assert.throws(() => basisRestriction(b, 0), RangeError);
    assert.throws(() => basisField(b, "candidates", 0), RangeError);
    // Every exposed byte array, list and record is a fresh copy; Values are shared and immutable.
    const x = basisBytes(b);
    x.fill(0);
    assert.equal(hex(basisBytes(b)), S);
    const d = basisDigest(b);
    d.fill(0);
    assert.equal(hex(basisDigest(b)), PUBLISHED.s.digest);
    basisPin(b).fill(0);
    const q = basisRequest(b, 0);
    q.issuers[0]!.key.fill(0);
    q.issuers.pop();
    assert.ok(q.response.form === "rows");
    q.response.commitment.fill(0);
    const again = basisRequest(b, 0);
    assert.equal(hex(again.issuers[0]!.key), J);
    assert.equal(again.issuers.length, 2);
    assert.ok(again.response.form === "rows");
    assert.notEqual(hex(again.response.commitment), "00".repeat(32));
    assert.equal(again.key, q.key);
    const c = basisComponent(b, 0, 0);
    c.source.fill(0);
    c.cutoffs.push([0n, 0n, false]);
    assert.deepEqual(basisComponent(b, 0, 0), { name: "L", source: unhex("53"), boundary: unhex("50"), cutoffs: [] });
    assert.equal(hex(basisPin(b)), clean(S_SPEC.pin));
    assert.equal(basisLength(b), 376);
    // Repeated use: the same answers and one projection per call, each independent of the Basis.
    const m = new BasisWork();
    const p1 = projectBasis(b, "candidates", m);
    const p2 = projectBasis(b, "candidates", m);
    assert.notEqual(p1, p2);
    assert.equal(hex(resultBytes(p1)), candidatesOf(S_SPEC));
    assert.equal(m.projections, 2);
    assert.equal(m.projectedOctets, 2 * unhex(candidatesOf(S_SPEC)).length);
    assert.ok(decodeResult(resultBytes(p1)).ok);
  });

  test("direct imports of the internal module offer no constructor, no lowered bypass and no handle from fields", () => {
    const exported = Object.keys(internal).sort();
    assert.deepEqual(exported.filter((k) => /construct|open|seal|state|make|from/i.test(k)), []);
    // The only producer of a BasisItem is decoding; its limits can be lowered, never raised.
    for (const k of Object.keys(BASIS_LIMITS) as (keyof BasisLimits)[]) {
      assert.throws(() => internal.decodeBasisWith(unhex(S), undefined, new BasisWork(), { ...BASIS_LIMITS, [k]: BASIS_LIMITS[k] + 1 }), TypeError, k);
    }
    const viaInternal = internal.decodeBasisWith(unhex(S), undefined, new BasisWork(), BASIS_LIMITS);
    assert.ok(viaInternal.ok && isBasis(viaInternal.basis));
    // Keep the parser prototype private. Replacing ref() there could disclose a mutable
    // view of the pin in the owned snapshot during a subsequent public decode.
    assert.equal("ShapeReader" in invocation, false);
    assert.equal("selections" in BASIS_LIMITS, false);
    assert.equal(typeof internal.BasisItem, "function");
    assert.throws(() => Object.getOwnPropertyDescriptor(internal.BasisItem.prototype, "constructor")!.value({}), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------

const comp = (name: string, cutoffs: Component4[3] = []): Component4 => [name, "53", "50", cutoffs];
const boolArg = (i: number) => [i, pair("00", "f5")] as const;
const names = (n: number) => range(n).map((i) => `e${i.toString().padStart(5, "0")}`);

describe("every ceiling fitted and crossed by one", () => {
  test("each structural allowance, with shared totals crossed in the later list", () => {
    const words: Partial<Record<keyof BasisLimits, string>> = {
      arguments: "allowance of arguments", publications: "allowance of publications", slots: "allowance of slots",
      components: "allowance of component appearances", restrictions: "allowance of restrictions", retained: "allowance of retained entries",
      cutoffs: "allowance of cutoffs", pathOrdinals: "allowance of path ordinals", requests: "allowance of request entries",
      fields: "field allowance", issuers: "issuers", issuerAppearances: "issuer appearances", argumentNodes: "expanded nodes",
      requestNodes: "expanded nodes",
    };
    const cases: [keyof BasisLimits, (n: number) => BasisSpec][] = [
      ["arguments", (n) => ({ ...S_SPEC, args: range(n).map(boolArg) })],
      // Each Bool pair: one type node and one payload node.
      ["argumentNodes", (n) => ({ ...S_SPEC, args: range(n / 2).map(boolArg) })],
      ["publications", (n) => ({ ...S_SPEC, publications: range(n).map((i) => [[i], K_PUB] as const) })],
      ["slots", (n) => ({ ...S_SPEC, slots: range(n).map(() => [comp("L")]) })],
      ["components", (n) => ({ ...S_SPEC, slots: [[comp("L")], names(n - 1).map((x) => comp(x))] })],
      ["restrictions", (n) => ({ ...S_SPEC, restrictions: range(n).map((i) => [[i], 0, [[0]]] as const) })],
      ["retained", (n) => ({ ...S_SPEC, restrictions: [[[0], 0, [[0]]], [[1], 0, range(n - 1).map((i) => [i] as const)]] })],
      ["cutoffs", (n) => ({ ...S_SPEC, slots: [[comp("L", [[0, 0, false]])]], restrictions: [[[0], 0, [[0, "N", "02", range(n - 1).map((i) => [1, i, false] as const)]]]] })],
      ["pathOrdinals", (n) => ({ ...S_SPEC, publications: [[[0, 0], K_PUB]], restrictions: [[range(n - 2).map(() => 0), 0, [[0]]]] })],
      ["requests", (n) => ({ ...S_SPEC, requests: names(n).map((x) => entry({ name: x, response: NULL })) })],
      // One output field, then n − 1 candidate fields.
      ["fields", (n) => ({ ...S_SPEC, candidates: pair(rec(...names(n - 1).map((x) => [x, ar("0d", rec())] as [string, string])), ar(...range(n - 1).map(() => "80"))) })],
      ["issuers", (n) => ({ ...S_SPEC, requests: [entry({ issuers: range(n).map((i) => [key32(i + 1), true] as Issuer), response: NULL })] })],
      ["issuerAppearances", (n) => ({ ...S_SPEC, requests: [entry({ issuers: [[K, true]], response: NULL }), entry({ name: "M", issuers: range(n - 1).map((i) => [key32(i + 1), true] as Issuer), response: NULL })] })],
      // A body key pair: record and Ref in type and payload, four nodes; a null response adds none.
      ["requestNodes", (n) => ({ ...S_SPEC, requests: names(n / 4).map((x) => entry({ name: x, response: NULL })) })],
    ];
    for (const [key, make] of cases) {
      for (const k of key === "argumentNodes" || key === "requestNodes" ? [8, 12] : [3, 5]) {
        assert.equal(run(basisHex(make(k)), lim({ [key]: k })), "decodes", `${key} fits at ${k}`);
        const over = key === "argumentNodes" || key === "requestNodes" ? lim({ [key]: k - 1 }) : lim({ [key]: k });
        const h = basisHex(key === "argumentNodes" || key === "requestNodes" ? make(k) : make(k + 1));
        assert.equal(run(h, over), "limit", `${key} crosses at ${k}`);
        assert.ok(message(h, over).includes(words[key]!), `${key}: ${message(h, over)}`);
      }
    }
  });

  test("the strict response itself fits at 65,536 nodes and stops one node later", () => {
    // The all index has an empty key. Its response type has 14 nodes (Set, row,
    // key, Header, seven fields and three Time children). The payload adds one Set
    // and 10 nodes per row plus one per present Time. Order by the first Header
    // field, author. 15 + 5,041 × 10 + 5,037 × 3 = 65,536.
    const type = ar("0d", rec(["key", ALL_KEY_T], ["value", HEADER_T]));
    const key = pair(ALL_KEY_T, ALL_KEY);
    const spec = (extra: boolean) => {
      const rows = range(5_041).map((i) => {
        const t = i < 5_037 ? ar("00") : "80";
        const authored = extra && i === 5_040 ? ar("00") : t;
        const header = ar(bs(key32(i)), authored, ar("02", "01"), t, tx("preview.1"), bs(key32(i)), t);
        return ar(ALL_KEY, header);
      });
      const response = pair(type, hd(4, rows.length) + rows.join(""));
      return basisHex({ ...S_SPEC, requests: [entry({ index: "all", key, response })] });
    };
    const m = new BasisWork();
    assert.equal(run(spec(false), BASIS_LIMITS, m), "decodes");
    assert.equal(m.requestNodes, 2 + 65_536);
    assert.equal(m.commitments, 1);
    assert.equal(run(spec(true), BASIS_LIMITS, m), "limit");
    assert.equal(m.commitments, 1);
  });

  test("per pair: 65,536 nodes and 128 type levels in an argument; each result record its own allowance", () => {
    // List(Bool) of 65,533: two type nodes, the list and 65,533 payload nodes.
    const list = (m: number) => pair(ar("0c", "00"), hd(4, m) + "f5".repeat(m));
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, list(65_533)]] })), "decodes");
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, list(65_534)]] })), "limit");
    // k nested Options around Bool: k + 1 type levels, payload None.
    const nest = (k: number) => pair("82 0b".repeat(k).replace(/ /g, "") + "00", "80");
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, nest(127)]] })), "decodes");
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, nest(128)]] })), "limit");
    // A record with two fields, each one tuple row holding a List(Bool) of m: 2 + 2 × (4 + 3 + m)
    // nodes, so m = 32,760 gives 65,536 (4.2 §5). One more element crosses in that record only.
    const tupleT = ar("0d", ar("0f", ar(ar("0c", "00"))));
    const row = (m: number) => ar(ar(hd(4, m) + "f5".repeat(m)));
    const rec2 = (a: string, b: string, m1: number, m2: number) => pair(rec([a, tupleT], [b, tupleT]), ar(row(m1), row(m2)));
    const full = { ...S_SPEC, outputs: rec2("o", "p", 32_760, 32_760), candidates: rec2("c", "d", 32_760, 32_760) };
    assert.equal(run(basisHex(full)), "decodes");
    assert.equal(run(basisHex({ ...full, outputs: rec2("o", "p", 32_760, 32_761) })), "limit");
    assert.equal(run(basisHex({ ...full, candidates: rec2("c", "d", 32_761, 32_760) })), "limit");
    // A Basis whose records fill their allowances still projects: the result reader has the same ones.
    const b = item(basisHex(full));
    assert.ok(decodeResult(resultBytes(projectBasis(b, "candidates"))).ok);
  });
});

describe("competing faults at an aggregate crossing", () => {
  const bareRefKey = pair("06", bs("e3".repeat(32)));
  test("a bad key before an oversized issuer list; a bad first issuer in an oversized list", () => {
    const one = lim({ issuers: 1 });
    const two: Issuer[] = [["00".repeat(31), true], [K, true]];
    const badKey = basisHex({ ...S_SPEC, requests: [entry({ key: bareRefKey, issuers: [[J, true], [K, true]] })] });
    assert.equal(run(badKey, one), "invalid-basis");
    const badIssuer = basisHex({ ...S_SPEC, requests: [entry({ issuers: two })] });
    assert.equal(run(badIssuer, one), "limit");
    // The same oversized list under another profile, and truncated.
    const items = basisItems({ ...S_SPEC, requests: [entry({ issuers: two })] });
    assert.equal(run(ar(items[0]!, "02", tx("preview.2"), ...items.slice(3)), one), "unsupported");
    assert.equal(run(badIssuer.slice(0, -2), one), "invalid-encoding");
    // Across entries: the appearance allowance counts every list.
    assert.equal(run(basisHex({ ...S_SPEC, requests: [entry({ name: "A", issuers: [[J, true], [K, true]], response: NULL }), entry({ key: bareRefKey })] }), lim({ issuerAppearances: 2 })), "invalid-basis");
    assert.equal(run(basisHex({ ...S_SPEC, requests: [entry({ name: "A", issuers: [[J, true], [K, true]], response: NULL }), entry({ issuers: two })] }), lim({ issuerAppearances: 3 })), "limit");
  });

  test("request nodes crossed by a mistyped and by a valid response; by a repeated and by an increasing triple", () => {
    // S's table: the body key costs 4 nodes, E's response 16 (type: Set, record, key record and its
    // Ref, value record and 7 fields with three Options of Time, 15; payload: the empty Set, 1).
    const m = new BasisWork();
    assert.equal(run(S, BASIS_LIMITS, m), "decodes");
    assert.equal(m.requestNodes, 20);
    assert.equal(run(S, lim({ requestNodes: 20 })), "decodes");
    assert.equal(run(S, lim({ requestNodes: 19 })), "limit");
    const mistyped = basisHex({ ...S_SPEC, requests: [entry({ response: pair(ar("0d", rec()), "80") })] });
    assert.equal(run(mistyped, lim({ requestNodes: 4 })), "invalid-basis");
    assert.equal(run(S, lim({ requestNodes: 4 })), "limit");
    // Two null entries: 4 + 4 nodes. At 7 the second key crosses; a repeat is still a fault.
    const repeat = basisHex({ ...S_SPEC, requests: [entry({ response: NULL }), entry({ response: NULL, qualification: "00" })] });
    assert.equal(run(repeat, lim({ requestNodes: 7 })), "invalid-basis");
    const increasing = basisHex({ ...S_SPEC, requests: [entry({ response: NULL }), entry({ name: "M", response: NULL })] });
    assert.equal(run(increasing, lim({ requestNodes: 8 })), "decodes");
    assert.equal(run(increasing, lim({ requestNodes: 7 })), "limit");
    // Arguments: a malformed pair at the crossing is a fault; a valid one crosses.
    assert.equal(run(basisHex({ ...S_SPEC, args: [boolArg(0), [1, pair("01", ar("02", "04"))]] }), lim({ argumentNodes: 2 })), "invalid-basis");
    assert.equal(run(basisHex({ ...S_SPEC, args: [boolArg(0), [1, pair("01", ar("01", "02"))]] }), lim({ argumentNodes: 3 })), "limit");
    // A duplicate ordinal at the crossing pair is a fault before the pair is read.
    assert.equal(run(basisHex({ ...S_SPEC, args: [boolArg(0), [0, pair("01", ar("01", "02"))]] }), lim({ argumentNodes: 3 })), "invalid-basis");
  });
});

// ---------------------------------------------------------------------------------------------

/** 2^(8(w−1)): the smallest integer of w octets. With d = n + 1 the fraction is reduced. */
const wide = (w: number) => 1n << BigInt(8 * (w - 1));
/** A Number payload n/d of widths w1 × w2: w1 · w2 fraction units. */
const num = (w1: number, w2: number) => ar(int(wide(w1)), int(wide(w2) + 1n));

describe("one fraction budget across every embedded pair", () => {
  // Five places, 1,048,576 units: an argument 512 × 512, an incoming key's Target 512 × 512, a strict
  // row's position 512 × 512 (its key's Target is Text "z": none), outputs 256 × 512, candidates
  // 256 × 512. Every other Number is absent. 4 × 262,144 = 1,048,576.
  const keyT = INCOMING_T.t;
  const key = pair(keyT, incomingKey({ target: ar("01", ...[int(wide(512)), int(wide(512) + 1n)]) }));
  const rowFor = (position: string) => ar(ar(ar(tg.text("z")), ar("80", position, bs("11".repeat(32)), tx("r"), tg.text("z"))));
  const numT = ar("0d", rec(["n", "01"]));
  const numRecord = (label: string, w1: number, w2: number) => [label, numT, ar(ar(num(w1, w2)))] as const;
  const record = (...fs: (readonly [string, string, string])[]) => pair(rec(...fs.map(([l, t]) => [l, t] as [string, string])), ar(...fs.map(([, , p]) => p)));
  const spec = (extra: (readonly [string, string, string])[] = []): BasisSpec => ({
    ...S_SPEC,
    args: [[0, pair("01", num(512, 512))]],
    requests: [entry({ index: "incoming", key, response: pair(ar("0d", rec(["key", keyT], ["value", POINTER_T])), rowFor(num(512, 512))) })],
    outputs: record(numRecord("o", 256, 512)),
    candidates: record(numRecord("c", 256, 512), ...extra),
  });
  test("fits exactly, then one more unit in the last record crosses", () => {
    assert.equal(4 * 512 * 512, FRACTION_BUDGET);
    const m = new BasisWork();
    assert.equal(run(basisHex(spec()), BASIS_LIMITS, m), "decodes");
    assert.equal(m.fractions, FRACTION_BUDGET);
    // 0/1 in another candidate field: width 1 × 1, one unit.
    const one = ["d", numT, ar(ar(ar("00", "01")))] as const;
    const over = new BasisWork();
    assert.equal(run(basisHex(spec([one])), BASIS_LIMITS, over), "limit");
    assert.equal(over.fractions, FRACTION_BUDGET);
    // The same item on a reused meter: a fresh budget per item, and the counts accumulate.
    assert.equal(run(basisHex(spec()), BASIS_LIMITS, m), "decodes");
    assert.equal(m.fractions, 2 * FRACTION_BUDGET);
    // The projection reads the two records with its own fresh budget: 2 × 131,072 units.
    const b = item(basisHex(spec()));
    const pm = new BasisWork();
    projectBasis(b, "answer", pm);
    assert.equal(pm.projectionFractions, 2 * 256 * 512);
  });
});

describe("linear counts", () => {
  test("sequence heads include empty paths, nested lists and the one that crosses", () => {
    const m = new BasisWork();
    // Wide: five outer lists, three publication paths, two root slots, three component
    // cutoff lists, two call paths and two retained lists, one narrowing cutoff list,
    // thirteen issuer lists. The two result records are embedded pairs.
    assert.equal(run(basisHex(WIDE_SPEC), BASIS_LIMITS, m), "decodes");
    assert.equal(m.sequences, 5 + 3 + 2 + 3 + 2 + 2 + 1 + 13);
    // S adds the five outer lists, one slot, one cutoff list and the oversized issuer list.
    assert.equal(run(S, lim({ issuers: 1 }), m), "limit");
    assert.equal(m.sequences, 31 + 8);
    assert.equal(m.issuers, 26);
    assert.equal(run(S, lim({ slots: 0 }), m), "limit");
    assert.equal(m.sequences, 31 + 8 + 3);
  });

  test("repeated long names, long keys and identical empty commitments scale linearly", () => {
    const counts = (n: number, len: number) => {
      const name = "n".repeat(len);
      const keys = range(n).map((i) => pair(INCOMING_T.t, incomingKey({ target: tg.text("t".repeat(len) + i.toString().padStart(4, "0")) })));
      const zt = ar("0d", rec(["key", INCOMING_T.t], ["value", POINTER_T]));
      const m = new BasisWork();
      const h = basisHex({ ...S_SPEC, requests: keys.map((k) => entry({ name, index: "incoming", key: k, response: pair(zt, "80") })) });
      assert.equal(run(h, BASIS_LIMITS, m), "decodes");
      return { octets: unhex(h).length, m };
    };
    const a = counts(100, 1000);
    const b = counts(200, 1000);
    // Each adjacent comparison reads the whole equal name, the index and the keys through their
    // first difference: proportional to the entries.
    assert.equal(b.m.tripleComparisons, 2 * a.m.tripleComparisons + 1);
    assert.ok(b.m.tripleOctets <= 2 * a.m.tripleOctets + a.m.tripleOctets / a.m.tripleComparisons + 1);
    assert.ok(b.m.tripleOctets >= 2 * a.m.tripleOctets);
    assert.equal(b.m.commitments, 2 * a.m.commitments);
    assert.equal(b.m.commitmentOctets, 2 * a.m.commitmentOctets);
    assert.equal(b.m.hashes, 2 * a.m.hashes - 1);
    assert.equal(b.m.framedOctets - b.octets - b.m.pairScanOctets, 0);
    assert.ok(b.m.framedOctets <= 2 * b.octets);
    // Identical empty commitments are each derived and kept.
    const bb = item(basisHex({ ...S_SPEC, requests: range(3).map((i) => entry({ name: `n${i}` })) }));
    const cs = range(3).map((i) => {
      const r = basisRequest(bb, i).response;
      assert.ok(r.form === "rows");
      return hex(r.commitment);
    });
    assert.equal(new Set(cs).size, 1);
    assert.equal(cs.length, 3);
  });
});
