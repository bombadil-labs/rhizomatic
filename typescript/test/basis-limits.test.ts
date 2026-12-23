import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  basisArgument, basisBytes, basisComponent, basisDigest, basisField, basisLength, basisPin, basisPublication, basisRequest,
  basisRestriction, BasisItem, decodeBasis, isBasis, projectBasis, sameBasis,
} from "../src/basis.ts";
import { DEFAULT_LIMITS, type Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { decodeResult, resultBytes } from "../src/result.ts";
import {
  ar, basisHex, basisItems, bs, candidatesOf, clean, entry, hd, hex, int, J, K, K_PUB, NULL, pair, PUBLISHED, rec, S_SPEC,
  tx, unhex, type BasisSpec, type Component4, type Issuer,
} from "./basis-fixture.ts";
import { INCOMING_T, incomingKey, POINTER_T, tg } from "./hand.ts";

const S = basisHex(S_SPEC);
const run = (h: string, limits?: Limits): string => {
  try {
    const d = decodeBasis(unhex(h), undefined, limits);
    return d.ok ? "decodes" : d.reason;
  } catch (error) {
    if (error instanceof ExecutionLimit) return "limit";
    throw error;
  }
};
const item = (h: string | Uint8Array, expected?: Uint8Array) => {
  const d = decodeBasis(typeof h === "string" ? unhex(h) : h, expected);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.basis;
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const key32 = (i: number) => i.toString(16).padStart(64, "0");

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

  test("detached views, non-views, bad digests and invalid limits throw TypeError", () => {
    const buf = new ArrayBuffer(unhex(S).length);
    new Uint8Array(buf).set(unhex(S));
    const view = new Uint8Array(buf);
    buf.transfer();
    assert.throws(() => decodeBasis(view), TypeError);
    assert.throws(() => decodeBasis(unhex(S), view), TypeError);
    assert.throws(() => decodeBasis([1, 2] as unknown as Uint8Array), TypeError);
    assert.throws(() => decodeBasis(new DataView(new ArrayBuffer(4)) as unknown as Uint8Array), TypeError);
    for (const n of [0, 31, 33]) assert.throws(() => decodeBasis(unhex(S), new Uint8Array(n)), TypeError);
    assert.throws(() => decodeBasis(unhex(S), undefined, { itemOctets: -1 }), TypeError);
    assert.throws(() => decodeBasis(unhex(S), undefined, { unknown: 1 } as never), TypeError);
  });

  test("the itemOctets limit is checked on the true extent before copying", () => {
    assert.throws(() => decodeBasis(new Uint8Array(DEFAULT_LIMITS.itemOctets + 1)), ExecutionLimit);
    assert.equal(run(S, { itemOctets: 376 }), "decodes");
    assert.equal(run(S, { itemOctets: 375 }), "limit");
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
    const p1 = projectBasis(b, "candidates");
    const p2 = projectBasis(b, "candidates");
    assert.notEqual(p1, p2);
    assert.equal(hex(resultBytes(p1)), candidatesOf(S_SPEC));
    assert.ok(decodeResult(resultBytes(p1)).ok);
  });
});

const comp = (name: string, cutoffs: Component4[3] = []): Component4 => [name, "53", "50", cutoffs];
const boolArg = (i: number) => [i, pair("00", "f5")] as const;
const names = (n: number) => range(n).map((i) => `e${i.toString().padStart(5, "0")}`);

describe("Basis decode hazards stop when lowered and pass by default", () => {
  test("steps stops structural lists when lowered; default passes", () => {
    const specs: BasisSpec[] = [
      { ...S_SPEC, args: range(6).map(boolArg) },
      { ...S_SPEC, publications: range(6).map((i) => [[i], K_PUB] as const) },
      { ...S_SPEC, slots: range(6).map(() => [comp("L")]) },
      { ...S_SPEC, restrictions: range(6).map((i) => [[i], 0, [[0]]] as const) },
      { ...S_SPEC, requests: names(6).map((x) => entry({ name: x, response: NULL })) },
      { ...S_SPEC, requests: [entry({ issuers: range(6).map((i) => [key32(i + 1), true] as Issuer), response: NULL })] },
    ];
    for (const s of specs) {
      const h = basisHex(s);
      assert.equal(run(h), "decodes");
      assert.equal(run(h, { steps: 3 }), "limit");
    }
  });

  test("depth: 128 type levels fit at default and 129 stop", () => {
    const nest = (k: number) => pair("82 0b".repeat(k).replace(/ /g, "") + "00", "80");
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, nest(127)]] })), "decodes");
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, nest(128)]] })), "limit");
    assert.equal(run(basisHex({ ...S_SPEC, args: [[0, nest(5)]] }), { depth: 5 }), "limit");
  });

  test("valueNodes and runNodes stop when lowered and pass by default", () => {
    const list = (m: number) => pair(ar("0c", "00"), hd(4, m) + "f5".repeat(m));
    const h = basisHex({ ...S_SPEC, args: [[0, list(20)]] });
    assert.equal(run(h), "decodes");
    assert.equal(run(h, { valueNodes: 10 }), "limit");
    assert.equal(run(h, { runNodes: 10 }), "limit");
    assert.equal(run(S, { runNodes: 15 }), "limit");
  });

  test("arithmetic stops across embedded pairs when lowered and passes by default", () => {
    const wide = (w: number) => 1n << BigInt(8 * (w - 1));
    const num = (w1: number, w2: number) => ar(int(wide(w1)), int(wide(w2) + 1n));
    const keyT = INCOMING_T.t;
    const key = pair(keyT, incomingKey({ target: ar("01", ...[int(wide(128)), int(wide(128) + 1n)]) }));
    const rowFor = (position: string) => ar(ar(ar(tg.text("z")), ar("80", position, bs("11".repeat(32)), tx("r"), tg.text("z"))));
    const numT = ar("0d", rec(["n", "01"]));
    const numRecord = (label: string, w1: number, w2: number) => [label, numT, ar(ar(num(w1, w2)))] as const;
    const record = (...fs: (readonly [string, string, string])[]) => pair(rec(...fs.map(([l, t]) => [l, t] as [string, string])), ar(...fs.map(([, , p]) => p)));
    const spec: BasisSpec = {
      ...S_SPEC,
      args: [[0, pair("01", num(128, 128))]],
      requests: [entry({ index: "incoming", key, response: pair(ar("0d", rec(["key", keyT], ["value", POINTER_T])), rowFor(num(128, 128))) })],
      outputs: record(numRecord("o", 64, 128)),
      candidates: record(numRecord("c", 64, 128)),
    };
    const h = basisHex(spec);
    assert.equal(run(h), "decodes");
    assert.equal(run(h, { arithmetic: 10_000 }), "limit");
    const b = item(h);
    assert.ok(decodeResult(resultBytes(projectBasis(b, "answer"))).ok);
    assert.throws(() => projectBasis(b, "answer", { steps: 0 }), ExecutionLimit);
  });
});

describe("competing faults with lowered limits", () => {
  const bareRefKey = pair("06", bs("e3".repeat(32)));
  test("framing and profile faults decide before structural limits", () => {
    const two: Issuer[] = [["00".repeat(31), true], [K, true]];
    const badKey = basisHex({ ...S_SPEC, requests: [entry({ key: bareRefKey, issuers: [[J, true], [K, true]] })] });
    assert.equal(run(badKey, { steps: 100 }), "invalid-basis");
    const badIssuer = basisHex({ ...S_SPEC, requests: [entry({ issuers: two })] });
    const items = basisItems({ ...S_SPEC, requests: [entry({ issuers: two })] });
    assert.equal(run(ar(items[0]!, "02", tx("preview.2"), ...items.slice(3)), { steps: 1 }), "unsupported");
    assert.equal(run(badIssuer.slice(0, -2), { steps: 1 }), "invalid-encoding");
  });

  test("a duplicate ordinal or mistyped response still returns invalid-basis", () => {
    const mistyped = basisHex({ ...S_SPEC, requests: [entry({ response: pair(ar("0d", rec()), "80") })] });
    assert.equal(run(mistyped), "invalid-basis");
    const repeat = basisHex({ ...S_SPEC, requests: [entry({ response: NULL }), entry({ response: NULL, qualification: "00" })] });
    assert.equal(run(repeat), "invalid-basis");
    assert.equal(run(basisHex({ ...S_SPEC, args: [boolArg(0), [1, pair("01", ar("02", "04"))]] })), "invalid-basis");
    assert.equal(run(basisHex({ ...S_SPEC, args: [boolArg(0), [0, pair("01", ar("01", "02"))]] })), "invalid-basis");
  });
});

describe("identical empty commitments", () => {
  test("identical empty commitments are each derived and kept", () => {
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
