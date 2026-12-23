import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { DEFAULT_LIMITS, type Limits } from "../src/limits.ts";
import {
  decodeReplayItem, evaluationAuthentication, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRevision, isReplayItem,
  replayBasis, replayEvaluation, ReplayItem, replayItemBytes, replayItemDigest, replayItemKind, replayItemLength, sameReplayItem,
} from "../src/replay.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { INCOMING_T, incomingKey, int, rec, tg } from "./hand.ts";
import {
  ar, bs, evaluationHex, evaluationItems, G, hd, hex, J, K, O_REF, pair, replayHex, sha, TWO, TWO_REQUEST, TWO_SPEC, tx, unhex, Y,
  type Authority, type EvaluationSpec,
} from "./replay-fixture.ts";

const E2 = evaluationHex(TWO_SPEC);
const R2 = replayHex(TWO.evaluation.digest, TWO.basis);
const big = (h: string): Uint8Array => {
  const b = Uint8Array.from(Buffer.from(h, "hex"));
  assert.equal(b.length * 2, h.length);
  return b;
};
const run = (h: string | Uint8Array, limits?: Limits, domain: "evaluation" | "replay" = "evaluation"): string => {
  try {
    const d = decodeReplayItem(domain, typeof h === "string" ? big(h) : h, undefined, limits);
    return d.ok ? "decodes" : d.reason;
  } catch (error) {
    if (error instanceof ExecutionLimit) return "limit";
    throw error;
  }
};
const item = (h: string | Uint8Array, domain: "evaluation" | "replay" = "evaluation", expected?: Uint8Array) => {
  const d = decodeReplayItem(domain, typeof h === "string" ? big(h) : h, expected);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.item;
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const key32 = (i: number) => i.toString(16).padStart(64, "0");
const names = (n: number) => range(n).map((i) => `e${i.toString().padStart(5, "0")}`);
const bodyKey = (i: number) => pair(rec(["ref", "06"]), ar(bs(key32(i))));
const spec = (o: Partial<EvaluationSpec>): EvaluationSpec => ({ ...TWO_SPEC, ...o });
const issuers = (n: number, from = 1) => range(n).map((i) => [key32(i + from), J, O_REF] as Authority);

describe("host arguments, ownership and handles", () => {
  test("offset, shadowed, subclassed, overlapping and shared views: the item owns one snapshot", () => {
    const bytes = unhex(E2);
    const slab = Buffer.alloc(bytes.length + 64, 0xa5);
    slab.set(bytes, 20);
    const e1 = item(slab.subarray(20, 20 + bytes.length));
    slab.fill(0);
    assert.equal(hex(replayItemBytes(e1)), E2);
    assert.equal(hex(evaluationAuthentication(e1, 0).proof), Y);
    const shadow = unhex(E2);
    Object.defineProperty(shadow, "length", { value: 3 });
    Object.defineProperty(shadow, "byteOffset", { value: 7 });
    Object.defineProperty(shadow, "buffer", { value: new ArrayBuffer(2) });
    assert.equal(hex(replayItemBytes(item(shadow))), E2);
    class Sly extends Uint8Array {
      override get length(): number { throw new Error("a caller getter ran"); }
    }
    assert.equal(hex(replayItemBytes(item(new Sly(unhex(E2))))), E2);
    const sab = new SharedArrayBuffer(bytes.length + 32);
    const both = new Uint8Array(sab);
    both.set(bytes, 0);
    both.set(unhex(TWO.evaluation.digest), bytes.length);
    const e2 = item(new Uint8Array(sab, 0, bytes.length), "evaluation", new Uint8Array(sab, bytes.length, 32));
    both.fill(0xff);
    assert.equal(hex(replayItemBytes(e2)), E2);
    assert.equal(hex(replayItemDigest(e2)), TWO.evaluation.digest);
    const inside = unhex(R2);
    assert.deepEqual(decodeReplayItem("replay", inside, inside.subarray(32, 64)), { ok: false, reason: "address-mismatch" });
    assert.deepEqual(decodeReplayItem("replay", inside, unhex(TWO.evaluation.digest)), { ok: false, reason: "address-mismatch" });
  });

  test("detached views, non-views, bad domains, bad digests and invalid limits throw TypeError", () => {
    const buf = new ArrayBuffer(unhex(E2).length);
    new Uint8Array(buf).set(unhex(E2));
    const view = new Uint8Array(buf);
    buf.transfer();
    assert.throws(() => decodeReplayItem("evaluation", view), TypeError);
    assert.throws(() => decodeReplayItem("evaluation", unhex(E2), view), TypeError);
    assert.throws(() => decodeReplayItem("evaluation", [1, 2] as unknown as Uint8Array), TypeError);
    assert.throws(() => decodeReplayItem("evaluation", new DataView(new ArrayBuffer(4)) as unknown as Uint8Array), TypeError);
    for (const d of ["basis", "Evaluation", "rhizomatic.replay", undefined, 0]) {
      assert.throws(() => decodeReplayItem(d as "replay", unhex(R2)), TypeError, String(d));
    }
    for (const n of [0, 31, 33]) assert.throws(() => decodeReplayItem("replay", unhex(R2), new Uint8Array(n)), TypeError);
    assert.throws(() => decodeReplayItem("other" as "replay", new Uint8Array(DEFAULT_LIMITS.itemOctets + 1)), TypeError);
    assert.throws(() => decodeReplayItem("evaluation", unhex(E2), undefined, { itemOctets: -1 }), TypeError);
  });

  test("itemOctets: the true extent before copying, fitted and crossed", () => {
    assert.throws(() => decodeReplayItem("evaluation", new Uint8Array(DEFAULT_LIMITS.itemOctets + 1)), ExecutionLimit);
    assert.equal(run(new Uint8Array(DEFAULT_LIMITS.itemOctets)), "invalid-encoding");
    const over = new Uint8Array(DEFAULT_LIMITS.itemOctets + 1);
    Object.defineProperty(over, "length", { value: 98 });
    assert.throws(() => decodeReplayItem("replay", over), ExecutionLimit);
    assert.equal(run(R2, { itemOctets: 98 }, "replay"), "decodes");
    assert.equal(run(R2, { itemOctets: 97 }, "replay"), "limit");
    assert.equal(run(E2, { itemOctets: 577 }), "decodes");
    assert.equal(run(E2, { itemOctets: 576 }), "limit");
  });

  test("forged and proxied handles, wrong kinds, bad positions, fresh copies and repeated use", () => {
    const e = item(E2);
    const r = item(R2, "replay");
    for (const forged of [{}, Object.create(ReplayItem.prototype), new Proxy(e, {}), null, undefined]) {
      assert.equal(isReplayItem(forged), false);
      assert.throws(() => replayItemBytes(forged as ReplayItem), TypeError);
      assert.throws(() => evaluationContext(forged as ReplayItem), TypeError);
      assert.throws(() => replayBasis(forged as ReplayItem), TypeError);
      assert.throws(() => sameReplayItem(forged as ReplayItem, e), TypeError);
    }
    assert.throws(() => new (ReplayItem as unknown as new (...a: unknown[]) => ReplayItem)(Symbol("replay item"), {}), TypeError);
    assert.throws(() => Reflect.construct(ReplayItem, [undefined, {}]), TypeError);
    assert.throws(() => replayBasis(e), TypeError);
    assert.throws(() => replayEvaluation(e), TypeError);
    for (const f of [evaluationInvocation, evaluationContext] as ((x: ReplayItem) => unknown)[]) assert.throws(() => f(r), TypeError);
    assert.throws(() => evaluationRequest(r, 0), TypeError);
    assert.throws(() => sameReplayItem(e, r), TypeError);
    const sneaky = { valueOf() { throw new Error("caller code ran"); } } as unknown as number;
    for (const bad of [-1, 1, 0.5, NaN, "0" as unknown as number, 2 ** 53, sneaky]) {
      assert.throws(() => evaluationRequest(e, bad), RangeError);
      assert.throws(() => evaluationRevision(e, bad), RangeError);
    }
    assert.throws(() => evaluationAuthentication(e, 2), RangeError);
    assert.throws(() => evaluationAuthentication(e, -1), RangeError);
    replayItemBytes(e).fill(0);
    replayItemDigest(e).fill(0);
    evaluationInvocation(e).fill(0);
    evaluationRevision(e, 0).revision.fill(0);
    const q = evaluationRequest(e, 0);
    q.authorities[0]!.issuer.fill(0);
    q.authorities[0]!.observation.fill(0);
    q.authorities.pop();
    const a = evaluationAuthentication(e, 0);
    for (const x of [a.proof, a.signer, a.ref, a.signature]) x.fill(0);
    replayBasis(r).fill(0);
    replayEvaluation(r).fill(0);
    assert.equal(hex(replayItemBytes(e)), E2);
    assert.equal(hex(replayItemDigest(e)), TWO.evaluation.digest);
    assert.equal(hex(evaluationInvocation(e)), TWO.invocation);
    assert.equal(hex(evaluationRevision(e, 0).revision), "01");
    const again = evaluationRequest(e, 0);
    assert.deepEqual(again.authorities.map((x) => [hex(x.issuer), hex(x.observer), hex(x.observation)]), [[K, J, O_REF]]);
    assert.equal(again.key, q.key);
    assert.equal(evaluationContext(e), evaluationContext(e));
    assert.deepEqual([hex(evaluationAuthentication(e, 0).proof), hex(evaluationAuthentication(e, 0).signer)], [Y, J]);
    assert.deepEqual([hex(replayBasis(r)), hex(replayEvaluation(r))], [TWO.basis, TWO.evaluation.digest]);
    assert.deepEqual([replayItemKind(e), replayItemKind(r), replayItemLength(e), replayItemLength(r)], ["evaluation", "replay", 577, 98]);
    assert.ok(Object.isFrozen(e) && Object.isFrozen(r));
  });

  test("equality: equal copies, a length difference and a last-octet difference", () => {
    const a = item(E2);
    assert.equal(sameReplayItem(a, item(E2)), true);
    assert.equal(sameReplayItem(a, item(evaluationHex(spec({ authentications: [Y] })))), false);
    const last = E2.slice(0, -2) + (unhex(E2)[576]! ^ 1).toString(16).padStart(2, "0");
    assert.equal(sameReplayItem(a, item(last)), false);
    const z = replayHex("00".repeat(32), "00".repeat(32));
    assert.equal(sameReplayItem(item(z, "replay"), item(z, "replay")), true);
  });

  test("each changed source module loads first in a fresh process", () => {
    const base = new URL("../src/", import.meta.url).href;
    for (const first of ["internal/replay", "replay"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        await import(new URL(${JSON.stringify(first + ".ts")}, ${JSON.stringify(base)}));
        const { decodeReplayItem, evaluationRequest } = await import(new URL("replay.ts", ${JSON.stringify(base)}));
        const d = decodeReplayItem("evaluation", Buffer.from(${JSON.stringify(E2)}, "hex"), Buffer.from(${JSON.stringify(TWO.evaluation.digest)}, "hex"));
        if (!d.ok || evaluationRequest(d.item, 0).revision !== 0) throw new Error("decode");
        const r = decodeReplayItem("replay", Buffer.from(${JSON.stringify(R2)}, "hex"));
        if (!r.ok) throw new Error("replay");
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});

describe("evaluation decode hazards stop when lowered and pass by default", () => {
  const named = (n: number, authorities: (i: number) => readonly Authority[] = () => [G]): EvaluationSpec => spec({
    revisions: names(n).map((x) => [x, "01"] as const), requests: names(n).map((x, i) => ({ ...TWO_REQUEST, name: x, authorities: authorities(i) })),
  });
  const proof = (i: number) => Y.slice(0, -8) + i.toString(16).padStart(8, "0");

  test("steps stops revisions, requests, authorities and authentications when lowered; default passes", () => {
    const cases: EvaluationSpec[] = [
      spec({ revisions: [["L", "01"], ...names(6).map((x) => [x, "01"] as const)] }),
      named(6),
      spec({ requests: [{ ...TWO_REQUEST, authorities: issuers(6) }] }),
      spec({ authentications: range(6).map(proof) }),
    ];
    for (const s of cases) {
      const h = evaluationHex(s);
      assert.equal(run(h), "decodes");
      assert.equal(run(h, { steps: 3 }), "limit");
    }
  });

  test("competing faults: profile and framing faults still decide", () => {
    const two: Authority[] = [["00".repeat(32), J, O_REF], G];
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, key: pair("06", bs(O_REF)), authorities: two }] }))), "invalid-evaluation");
    const items = evaluationItems(spec({ requests: [{ ...TWO_REQUEST, authorities: two }] }));
    assert.equal(run(ar(items[0]!, "02", tx("preview.2"), ...items.slice(3)), { steps: 1 }), "unsupported");
    assert.equal(run(ar(...items).slice(0, -2), { steps: 1 }), "invalid-encoding");
  });

  test("depth, valueNodes, runNodes and arithmetic stop when lowered and pass by default", () => {
    const ctx = (t: string, m: number) => pair(ar(t, ar(...(t === "0e" ? [ar(tx("l"), ar("0c", "00"))] : [ar("0c", "00")]))), ar(hd(4, m) + "f5".repeat(m)));
    assert.equal(run(evaluationHex(spec({ context: ctx("0e", 20) }))), "decodes");
    assert.equal(run(evaluationHex(spec({ context: ctx("0e", 20) })), { valueNodes: 15 }), "limit");
    assert.equal(run(evaluationHex(spec({ context: ctx("0f", 20) }))), "invalid-evaluation");
    const three = spec({ requests: [0, 1, 2].map((i) => ({ ...TWO_REQUEST, key: bodyKey(i) })) });
    assert.equal(run(evaluationHex(three)), "decodes");
    assert.equal(run(evaluationHex(three), { runNodes: 10 }), "limit");

    const nest = (k: number) => pair(ar("0e", ar(ar(tx("o"), "820b".repeat(k) + "00"))), ar("80"));
    assert.equal(run(evaluationHex(spec({ context: nest(126) }))), "decodes");
    assert.equal(run(evaluationHex(spec({ context: nest(127) }))), "limit");

    const wide = (w: number) => 1n << BigInt(8 * (w - 1));
    const num = (w1: number, w2: number) => ar(int(wide(w1)), int(wide(w2) + 1n));
    const numberContext = (...ws: (readonly [number, number])[]) =>
      pair(ar("0e", ar(...ws.map((_, i) => ar(tx(`n${i}`), "01")))), ar(...ws.map(([a, b]) => num(a, b))));
    const targetKey = (n: bigint, d: bigint) => pair(INCOMING_T.t, incomingKey({ target: ar("01", int(n), int(d)) }));
    const heavy = evaluationHex(spec({
      context: numberContext([128, 128], [128, 128]),
      requests: [
        { ...TWO_REQUEST, index: "incoming", key: targetKey(wide(128), wide(128) + 1n) },
        { ...TWO_REQUEST, index: "incoming", key: targetKey(wide(128) * 2n, wide(128) + 1n) },
      ],
    }));
    assert.equal(run(heavy), "decodes");
    assert.equal(run(heavy, { arithmetic: 10_000 }), "limit");

    const setCtx = (n: bigint, d: bigint) => pair(ar("0e", ar(ar(tx("s"), ar("0d", "01")))), ar(ar(ar("01", int(d)), ar(int(n), "01"))));
    const setH = evaluationHex(spec({ context: setCtx(1n << 1024n, (1n << 1024n) + 1n) }));
    assert.equal(run(setH), "decodes");
    assert.equal(run(setH, { arithmetic: 5_000 }), "limit");
  });

  test("out-of-order and absent request names still return invalid-evaluation", () => {
    const roomy = evaluationHex(spec({
      revisions: [["L", "01"], ["M", "01"]],
      requests: [{ ...TWO_REQUEST, name: "M" }, { ...TWO_REQUEST, name: "L", index: "incoming", key: pair(INCOMING_T.t, incomingKey({ target: tg.num(1, 2) })) }],
    }));
    assert.equal(run(roomy), "invalid-evaluation");
    const absent = evaluationHex(spec({
      revisions: [["L", "01"], ["M", "01"]],
      requests: [{ ...TWO_REQUEST, name: "M" }, { ...TWO_REQUEST, name: "K", index: "incoming", key: pair(INCOMING_T.t, incomingKey({ target: tg.num(1, 2) })) }],
    }));
    assert.equal(run(absent), "invalid-evaluation");
  });
});

describe("repeated calls after stops, and large inputs", () => {
  test("calls after a stop and a refusal each receive fresh allowances", () => {
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: issuers(6) }] })), { steps: 3 }), "limit");
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: [] }] }))), "invalid-evaluation");
    assert.equal(run(E2), "decodes");
    assert.equal(run(R2, undefined, "replay"), "decodes");
  });

  test("a long revision with 1,000 requests decodes and exposes views cleanly", () => {
    const long = "ab".repeat(1_000_000);
    const h = evaluationHex(spec({ revisions: [["L", long]], requests: range(1_000).map((i) => ({ ...TWO_REQUEST, key: bodyKey(i) })) }));
    const e = item(h, "evaluation");
    assert.equal(evaluationRequest(e, 999).revision, 0);
    assert.equal(evaluationRevision(e, 0).revision.length, 1_000_000);
    assert.equal(evaluationRequest(e, 0).key !== evaluationRequest(e, 1).key, true);
    assert.equal(hex(replayItemDigest(e)), sha(h));
  });

  test("a huge declared count in a short input fails framing before allocation", () => {
    const items = evaluationItems(TWO_SPEC);
    assert.equal(run("88" + items.slice(0, 4).join("") + "9b0000000100000000"), "invalid-encoding");
    const badList = "88" + items.slice(0, 4).join("") + hd(4, 20) + "f6".repeat(20) + items.slice(5).join("");
    assert.equal(run(badList, { steps: 5 }), "limit");
    assert.equal(run(badList), "invalid-evaluation");
  });
});
