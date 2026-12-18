// Slice 4.16 (docs/alg2/4-16-replay-reader.md), evidence 4: host arguments, ownership, sealed
// handles and meters, direct imports, then each private ceiling fitted and crossed by one, the
// competing faults at a crossing, one fraction budget across the context and the keys, the Number
// guard and linear counts. Items come from the hand encoder of ./replay-fixture.ts. Each node and
// fraction figure is worked out beside its assertion before the witness runs: a pair costs its type
// nodes plus its payload nodes, each container and scalar one node; a Number of widths w1 × w2
// costs w1 · w2 fraction units.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import * as internal from "../src/internal/replay.ts";
import { decodeReplayWith, loweredReplay, REPLAY_LIMITS, type ReplayLimits } from "../src/internal/replay.ts";
import {
  decodeReplayItem, evaluationAuthentication, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRevision, isReplayItem,
  replayBasis, replayEvaluation, ReplayItem, replayItemBytes, replayItemDigest, replayItemKind, replayItemLength, ReplayWork, sameReplayItem,
} from "../src/replay.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import { INCOMING_T, incomingKey, int, rec, tg } from "./hand.ts";
import {
  ar, bs, evaluationHex, evaluationItems, G, hd, hex, J, K, O_REF, pair, replayHex, sha, TWO, TWO_REQUEST, TWO_SPEC, tx, unhex, Y,
  type Authority, type EvaluationSpec, type Request,
} from "./replay-fixture.ts";

const E2 = evaluationHex(TWO_SPEC);
const R2 = replayHex(TWO.evaluation.digest, TWO.basis);
/** Large hex without the regular expression of ./hand.ts, which recurses per octet pair. */
const big = (h: string): Uint8Array => {
  const b = Uint8Array.from(Buffer.from(h, "hex"));
  assert.equal(b.length * 2, h.length);
  return b;
};
const lim = (o: Partial<ReplayLimits>) => loweredReplay({ ...REPLAY_LIMITS, ...o });
const run = (h: string | Uint8Array, limits: ReplayLimits = REPLAY_LIMITS, meter = new ReplayWork(), domain: "evaluation" | "replay" = "evaluation"): string => {
  try {
    const d = decodeReplayWith(domain, typeof h === "string" ? big(h) : h, undefined, meter, limits);
    return d.ok ? "decodes" : d.reason;
  } catch (error) {
    if (error instanceof ExecutionLimit) return "limit";
    throw error;
  }
};
const item = (h: string | Uint8Array, domain: "evaluation" | "replay" = "evaluation", expected?: Uint8Array, meter?: ReplayWork) => {
  const d = decodeReplayItem(domain, typeof h === "string" ? big(h) : h, expected, meter);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.item;
};
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const key32 = (i: number) => i.toString(16).padStart(64, "0");
const names = (n: number) => range(n).map((i) => `e${i.toString().padStart(5, "0")}`);
/** A distinct body key per position: the Ref's last octets count. */
const bodyKey = (i: number) => pair(rec(["ref", "06"]), ar(bs(key32(i))));
const spec = (o: Partial<EvaluationSpec>): EvaluationSpec => ({ ...TWO_SPEC, ...o });
const issuers = (n: number, from = 1) => range(n).map((i) => [key32(i + from), J, O_REF] as Authority);

// ---------------------------------------------------------------------------------------------

describe("host arguments, ownership and handles", () => {
  test("offset, shadowed, subclassed, overlapping and shared views: the item owns one snapshot", () => {
    const bytes = unhex(E2);
    const slab = Buffer.alloc(bytes.length + 64, 0xa5);
    slab.set(bytes, 20);
    const e1 = item(slab.subarray(20, 20 + bytes.length));
    slab.fill(0);
    assert.equal(hex(replayItemBytes(e1)), E2);
    // The retained fields are views into the snapshot, not into the caller's buffer.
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
    // The digest overlapping the input's end in one shared buffer, then overwritten.
    const sab = new SharedArrayBuffer(bytes.length + 32);
    const both = new Uint8Array(sab);
    both.set(bytes, 0);
    both.set(unhex(TWO.evaluation.digest), bytes.length);
    const e2 = item(new Uint8Array(sab, 0, bytes.length), "evaluation", new Uint8Array(sab, bytes.length, 32));
    both.fill(0xff);
    assert.equal(hex(replayItemBytes(e2)), E2);
    assert.equal(hex(replayItemDigest(e2)), TWO.evaluation.digest);
    // A digest that is a view of the input itself: compared with the item's own digest.
    const inside = unhex(R2);
    assert.deepEqual(decodeReplayItem("replay", inside, inside.subarray(32, 64)), { ok: false, reason: "address-mismatch" });
    // A Replay whose digest field equals its expected digest is still compared by SHA-256 of the item.
    assert.deepEqual(decodeReplayItem("replay", inside, unhex(TWO.evaluation.digest)), { ok: false, reason: "address-mismatch" });
  });

  test("detached views, non-views, bad domains, bad digests and forged or proxied meters throw TypeError", () => {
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
    const m = new ReplayWork();
    for (const bad of [{}, Object.create(ReplayWork.prototype), new Proxy(m, {}), null]) {
      assert.throws(() => decodeReplayItem("replay", unhex(R2), undefined, bad as ReplayWork), TypeError);
    }
    // Host arguments are checked before any count, even for an oversized input.
    assert.equal(m.items, 0);
    assert.throws(() => decodeReplayWith("evaluation", new Uint8Array(17_000_000), undefined, {}, REPLAY_LIMITS), TypeError);
    assert.throws(() => decodeReplayWith("other", new Uint8Array(17_000_000), undefined, m, REPLAY_LIMITS), TypeError);
    assert.throws(() => decodeReplayWith("evaluation", unhex(E2), undefined, m, { ...REPLAY_LIMITS, requests: 2_000 }), TypeError);
    assert.throws(() => loweredReplay({ ...REPLAY_LIMITS, octets: -1 }), TypeError);
    assert.equal(m.items, 0);
  });

  test("the octet ceiling: the true extent before copying, fitted and crossed", () => {
    const m = new ReplayWork();
    assert.throws(() => decodeReplayItem("evaluation", new Uint8Array(16_777_217), undefined, m), ExecutionLimit);
    assert.deepEqual([m.items, m.evaluations, m.inputOctets, m.copiedOctets, m.framedOctets], [1, 1, 0, 0, 0]);
    // 16,777,216 zero octets fit the ceiling and are refused by framing.
    assert.equal(run(new Uint8Array(16_777_216), REPLAY_LIMITS, m), "invalid-encoding");
    assert.equal(m.inputOctets, 16_777_216);
    // A shadowed length cannot hide the true extent.
    const big = new Uint8Array(16_777_217);
    Object.defineProperty(big, "length", { value: 98 });
    assert.throws(() => decodeReplayItem("replay", big), ExecutionLimit);
    assert.equal(run(R2, lim({ octets: 98 }), new ReplayWork(), "replay"), "decodes");
    assert.equal(run(R2, lim({ octets: 97 }), new ReplayWork(), "replay"), "limit");
    assert.equal(run(E2, lim({ octets: 577 })), "decodes");
    assert.equal(run(E2, lim({ octets: 576 })), "limit");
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
    // The wrong kind of handle for an accessor, and a comparison across kinds.
    assert.throws(() => replayBasis(e), TypeError);
    assert.throws(() => replayEvaluation(e), TypeError);
    for (const f of [evaluationInvocation, evaluationContext] as ((x: ReplayItem) => unknown)[]) assert.throws(() => f(r), TypeError);
    assert.throws(() => evaluationRequest(r, 0), TypeError);
    assert.throws(() => sameReplayItem(e, r), TypeError);
    // Bad positions, including a value whose valueOf would run caller code.
    const sneaky = { valueOf() { throw new Error("caller code ran"); } } as unknown as number;
    for (const bad of [-1, 1, 0.5, NaN, "0" as unknown as number, 2 ** 53, sneaky]) {
      assert.throws(() => evaluationRequest(e, bad), RangeError);
      assert.throws(() => evaluationRevision(e, bad), RangeError);
    }
    assert.throws(() => evaluationAuthentication(e, 2), RangeError);
    assert.throws(() => evaluationAuthentication(e, -1), RangeError);
    // Every exposed byte array, list and record is a fresh copy; Values are shared and immutable.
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

  test("equality counts: equal copies, a length difference and a last-octet difference", () => {
    const m = new ReplayWork();
    const a = item(E2);
    assert.equal(sameReplayItem(a, item(E2), m), true);
    assert.deepEqual([m.equalities, m.equalityOctets], [1, 577]);
    assert.equal(sameReplayItem(a, item(evaluationHex(spec({ authentications: [Y] }))), m), false);
    assert.deepEqual([m.equalities, m.equalityOctets], [2, 577]);
    // The last octet of X's signature, flipped: same shape, same order, a different item.
    const last = E2.slice(0, -2) + (unhex(E2)[576]! ^ 1).toString(16).padStart(2, "0");
    assert.equal(sameReplayItem(a, item(last), m), false);
    assert.deepEqual([m.equalities, m.equalityOctets], [3, 577 + 577]);
    // Two Replay items with equal digests in both fields are still compared by their octets.
    const z = replayHex("00".repeat(32), "00".repeat(32));
    assert.equal(sameReplayItem(item(z, "replay"), item(z, "replay"), m), true);
    assert.deepEqual([m.equalities, m.hashes], [4, 0]);
  });

  test("direct imports of the internal module: no constructor, no raised limit, no handle from fields", () => {
    const exported = Object.keys(internal).sort();
    assert.deepEqual(exported.filter((k) => /construct|open|seal|state|make|from|Shape|Reader/i.test(k)), []);
    for (const k of Object.keys(REPLAY_LIMITS) as (keyof ReplayLimits)[]) {
      assert.throws(() => internal.decodeReplayWith("evaluation", unhex(E2), undefined, new ReplayWork(), { ...REPLAY_LIMITS, [k]: REPLAY_LIMITS[k] + 1 }), TypeError, k);
    }
    const viaInternal = internal.decodeReplayWith("evaluation", unhex(E2), undefined, new ReplayWork(), REPLAY_LIMITS);
    assert.ok(viaInternal.ok && isReplayItem(viaInternal.item));
    assert.throws(() => internal.sameReplayItemWith(viaInternal.item, viaInternal.item, {}), TypeError);
    assert.throws(() => internal.decodeReplayWith("evaluation", unhex(E2), undefined, new ReplayWork(), null as unknown as ReplayLimits), TypeError);
    assert.throws(() => Object.getOwnPropertyDescriptor(internal.ReplayItem.prototype, "constructor")!.value({}), TypeError);
    assert.ok(Object.isFrozen(REPLAY_LIMITS));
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

// ---------------------------------------------------------------------------------------------

describe("every ceiling fitted and crossed by one", () => {
  const words: Record<keyof ReplayLimits, string> = {
    octets: "octets", revisions: "allowance of revisions", requests: "allowance of requests", authorities: "allowance of authorities",
    authorityAppearances: "authority appearances", authentications: "allowance of authentications", keyNodes: "expanded nodes",
  };
  const message = (h: string, limits: ReplayLimits): string => {
    try {
      decodeReplayWith("evaluation", big(h), undefined, new ReplayWork(), limits);
    } catch (error) {
      if (error instanceof ExecutionLimit) return error.message;
      throw error;
    }
    return "no crossing";
  };
  /** Requests under distinct names e00000…, each with its own revision. */
  const named = (n: number, authorities: (i: number) => readonly Authority[] = () => [G]): EvaluationSpec => spec({
    revisions: names(n).map((x) => [x, "01"] as const), requests: names(n).map((x, i) => ({ ...TWO_REQUEST, name: x, authorities: authorities(i) })),
  });
  /** A proof shape only: Y with a counted signature. Ordered by the counter. */
  const proof = (i: number) => Y.slice(0, -8) + i.toString(16).padStart(8, "0");

  test("each structural allowance, lowered, with shared totals crossed in a later request", () => {
    const cases: [keyof ReplayLimits, (n: number) => EvaluationSpec][] = [
      ["revisions", (n) => spec({ revisions: [["L", "01"], ...names(n - 1).map((x) => [x, "01"] as const)] })],
      ["requests", (n) => named(n)],
      ["authorities", (n) => spec({ requests: [{ ...TWO_REQUEST, authorities: issuers(n) }] })],
      // One issuer in the first request, n − 1 in the second.
      ["authorityAppearances", (n) => named(2, (i) => (i === 0 ? [G] : issuers(n - 1)))],
      ["authentications", (n) => spec({ authentications: range(n).map(proof) })],
    ];
    for (const [key, make] of cases) {
      for (const k of [3, 5]) {
        assert.equal(run(evaluationHex(make(k)), lim({ [key]: k })), "decodes", `${key} fits at ${k}`);
        const h = evaluationHex(make(k + 1));
        assert.equal(run(h, lim({ [key]: k })), "limit", `${key} crosses at ${k}`);
        assert.ok(message(h, lim({ [key]: k })).includes(words[key]), `${key}: ${message(h, lim({ [key]: k }))}`);
      }
    }
  });

  test("the defaults: 17,408 revisions, 1,024 requests and authorities, 65,536 authentications, each crossed by one", () => {
    // Revisions: 17,408 distinct names fit; one more crosses before the first entry is read.
    const revs = (n: number) => spec({ revisions: [["L", "01"], ...names(n - 1).map((x) => [x, "01"] as const)] });
    assert.equal(run(evaluationHex(revs(17_408))), "decodes");
    assert.equal(run(evaluationHex(revs(17_409))), "limit");
    assert.equal(run(evaluationHex(named(1_024))), "decodes");
    assert.equal(run(evaluationHex(named(1_025))), "limit");
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: issuers(1_024) }] }))), "decodes");
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: issuers(1_025) }] }))), "limit");
    // 64 requests of 1,024 issuers fill 65,536 appearances; one more in a 65th request crosses.
    const appearances = (extra: boolean) => named(extra ? 65 : 64, (i) => (i < 64 ? issuers(1_024) : [G]));
    const m = new ReplayWork();
    assert.equal(run(evaluationHex(appearances(false)), REPLAY_LIMITS, m), "decodes");
    assert.equal(m.authorities, 65_536);
    assert.equal(run(evaluationHex(appearances(true))), "limit");
    // 65,536 proof shapes (11,075,584 octets of Bstrs) fit; 65,537 one-octet entries cross at the head.
    const full = evaluationHex(spec({ authentications: range(65_536).map(proof) }));
    const fm = new ReplayWork();
    assert.equal(run(full, REPLAY_LIMITS, fm), "decodes");
    assert.deepEqual([fm.proofShapes, fm.proofComparisons, fm.proofScanOctets], [65_536, 65_535, 65_536 * 167]);
    const items = evaluationItems(TWO_SPEC);
    const over = "88" + items.slice(0, 7).join("") + hd(4, 65_537) + "f6".repeat(65_537);
    const om = new ReplayWork();
    assert.equal(run(over, REPLAY_LIMITS, om), "limit");
    assert.deepEqual([om.authentications, om.proofShapes, om.hashes], [0, 0, 0]);
  });

  test("key nodes: an aggregate across keys, crossed by a valid, a malformed, a repeated and an absent-name key", () => {
    // A body key: record and Ref in type and payload, four nodes.
    const m = new ReplayWork();
    assert.equal(run(E2, REPLAY_LIMITS, m), "decodes");
    assert.equal(m.keyNodes, 4);
    const three = spec({ requests: [0, 1, 2].map((i) => ({ ...TWO_REQUEST, key: bodyKey(i) })) });
    assert.equal(run(evaluationHex(three), lim({ keyNodes: 12 })), "decodes");
    assert.equal(run(evaluationHex(three), lim({ keyNodes: 11 })), "limit");
    assert.ok(message(evaluationHex(three), lim({ keyNodes: 11 })).includes(words.keyNodes));
    const at = (q: Partial<Request>) => evaluationHex(spec({ requests: [{ ...TWO_REQUEST, key: bodyKey(0) }, { ...TWO_REQUEST, key: bodyKey(1), ...q }] }));
    // At 7 the second key crosses. A malformed or repeated crossing key refuses; a valid crossing
    // stops before its strict flag, even when the strict flag or the authorities are bad.
    assert.equal(run(at({ key: pair(rec(["ref", "07"]), ar(bs(key32(1)))) }), lim({ keyNodes: 7 })), "invalid-evaluation");
    assert.equal(run(at({ key: bodyKey(0) }), lim({ keyNodes: 7 })), "invalid-evaluation");
    assert.equal(run(at({ strict: "01" }), lim({ keyNodes: 7 })), "limit");
    assert.equal(run(at({ authorities: [] }), lim({ keyNodes: 7 })), "limit");
    assert.equal(run(at({ name: "K" }), lim({ keyNodes: 7 })), "invalid-evaluation");
    // And at 8 the same items decode or fail on their own fault.
    assert.equal(run(at({}), lim({ keyNodes: 8 })), "decodes");
    assert.equal(run(at({ strict: "01" }), lim({ keyNodes: 8 })), "invalid-evaluation");
  });

  test("authority appearances accumulate across three requests", () => {
    // Lists of 1, 1 and 2 under an allowance of 3: the third list crosses (1 + 1 + 2 = 4), although
    // no single list and no two adjacent lists exceed it. Lists of 1, 1 and 1 fit exactly.
    const three = (last: readonly Authority[]) => evaluationHex(spec({
      revisions: [["L", "01"], ["M", "01"], ["N", "01"]],
      requests: [{ ...TWO_REQUEST, authorities: [G] }, { ...TWO_REQUEST, name: "M", authorities: [G] }, { ...TWO_REQUEST, name: "N", authorities: last }],
    }));
    const m = new ReplayWork();
    assert.equal(run(three([G]), lim({ authorityAppearances: 3 }), m), "decodes");
    assert.equal(m.authorities, 3);
    const over = new ReplayWork();
    assert.equal(run(three([[J, J, O_REF], G]), lim({ authorityAppearances: 3 }), over), "limit");
    assert.deepEqual([over.authorities, over.sequences], [2, 5]);
  });

  test("competing faults at an authority crossing; the same crossing under another profile and truncated", () => {
    const one = lim({ authorities: 1 });
    const two: Authority[] = [["00".repeat(32), J, O_REF], G];
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, key: pair("06", bs(O_REF)), authorities: two }] })), one), "invalid-evaluation");
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: [G, ["00".repeat(32), J, O_REF]] }] })), one), "limit");
    const items = evaluationItems(spec({ requests: [{ ...TWO_REQUEST, authorities: two }] }));
    assert.equal(run(ar(items[0]!, "02", tx("preview.2"), ...items.slice(3)), one), "unsupported");
    assert.equal(run(ar(...items).slice(0, -2), one), "invalid-encoding");
    // The appearance allowance spans requests: a bad later key refuses before its list is read.
    const later = (q: Partial<Request>) => evaluationHex(spec({
      revisions: [["L", "01"], ["M", "01"]],
      requests: [{ ...TWO_REQUEST, authorities: [[J, J, O_REF], G] }, { ...TWO_REQUEST, name: "M", ...q }],
    }));
    assert.equal(run(later({ key: pair("06", bs(O_REF)), authorities: [G] }), lim({ authorityAppearances: 2 })), "invalid-evaluation");
    assert.equal(run(later({ authorities: [G] }), lim({ authorityAppearances: 2 })), "limit");
    assert.equal(run(later({ authorities: [G] }), lim({ authorityAppearances: 3 })), "decodes");
  });
});

// ---------------------------------------------------------------------------------------------

/** 2^(8(w−1)): the smallest integer of w octets. With d = n + 1 the fraction is reduced. */
const wide = (w: number) => 1n << BigInt(8 * (w - 1));
/** A Number payload n/d of widths w1 × w2: w1 · w2 fraction units. */
const num = (w1: number, w2: number) => ar(int(wide(w1)), int(wide(w2) + 1n));
const numberContext = (...ws: (readonly [number, number])[]) =>
  pair(ar("0e", ar(...ws.map((_, i) => ar(tx(`n${i}`), "01")))), ar(...ws.map(([a, b]) => num(a, b))));
const targetKey = (n: bigint, d: bigint) => pair(INCOMING_T.t, incomingKey({ target: ar("01", int(n), int(d)) }));

describe("per pair: nodes and type levels; one fraction budget across the context and the keys", () => {
  test("65,536 nodes in a record context fit; one more stops; a tuple context crossing stops first", () => {
    // {l: List(Bool)} with m elements: record, list and Bool types (3), the record, the list and m payload nodes.
    const ctx = (t: string, m: number) => pair(ar(t, ar(...(t === "0e" ? [ar(tx("l"), ar("0c", "00"))] : [ar("0c", "00")]))), ar(hd(4, m) + "f5".repeat(m)));
    // Everything but the context, measured on E2 whose empty context record costs 2 nodes.
    const base = new ReplayWork();
    assert.equal(run(E2, REPLAY_LIMITS, base), "decodes");
    const others = base.typeNodes + base.valueNodes - 2;
    const m = new ReplayWork();
    assert.equal(run(evaluationHex(spec({ context: ctx("0e", 65_531) })), REPLAY_LIMITS, m), "decodes");
    assert.equal(m.typeNodes + m.valueNodes - others, 65_536);
    assert.equal(run(evaluationHex(spec({ context: ctx("0e", 65_532) }))), "limit");
    // The same shape as a tuple: read whole first, so the crossing stops before the record test.
    assert.equal(run(evaluationHex(spec({ context: ctx("0f", 65_531) }))), "invalid-evaluation");
    assert.equal(run(evaluationHex(spec({ context: ctx("0f", 65_532) }))), "limit");
  });

  test("128 type levels in the context fit; 129 stop", () => {
    // {o: Option^k(Bool)}: the record at level 1, k Options, then Bool.
    const nest = (k: number) => pair(ar("0e", ar(ar(tx("o"), "820b".repeat(k) + "00"))), ar("80"));
    assert.equal(run(evaluationHex(spec({ context: nest(126) }))), "decodes");
    assert.equal(run(evaluationHex(spec({ context: nest(127) }))), "limit");
  });

  test("the context and two Target keys share 1,048,576 units; one more unit crosses at the last key", () => {
    assert.equal(4 * 512 * 512, FRACTION_BUDGET);
    // Context 512 × 512 twice, then two keys of 512 × 512; the second key's numerator begins 02, after 01.
    const two = (...extra: (readonly [number, number])[]) => evaluationHex(spec({
      context: numberContext([512, 512], [512, 512], ...extra),
      requests: [
        { ...TWO_REQUEST, index: "incoming", key: targetKey(wide(512), wide(512) + 1n) },
        { ...TWO_REQUEST, index: "incoming", key: targetKey(wide(512) * 2n, wide(512) + 1n) },
      ],
    }));
    const m = new ReplayWork();
    assert.equal(run(two(), REPLAY_LIMITS, m), "decodes");
    // One more unit in the context (1/2, widths 1 × 1): the last key crosses.
    const over = new ReplayWork();
    assert.equal(run(two([1, 1]), REPLAY_LIMITS, over), "limit");
    assert.equal(m.fractions, FRACTION_BUDGET);
    assert.deepEqual([over.contexts, over.keys, over.fractions], [1, 1, FRACTION_BUDGET + 1 - 512 * 512]);
    // A fresh budget for each item on one meter: the same item decodes again.
    assert.equal(run(two(), REPLAY_LIMITS, m), "decodes");
    assert.equal(m.fractions, 2 * FRACTION_BUDGET);
  });

  test("a present name out of order stops at its crossing key; an absent name there refuses first", () => {
    // The context spends every unit. Request 0 names M; request 1 a name before M, then a Target key of one unit.
    const h = (name: string) => evaluationHex(spec({
      revisions: [["L", "01"], ["M", "01"]], context: numberContext([512, 512], [512, 512], [512, 512], [512, 512]),
      requests: [{ ...TWO_REQUEST, name: "M" }, { ...TWO_REQUEST, name, index: "incoming", key: pair(INCOMING_T.t, incomingKey({ target: tg.num(1, 2) })) }],
    }));
    const m = new ReplayWork();
    assert.equal(run(h("L"), REPLAY_LIMITS, m), "limit");
    assert.deepEqual([m.nameSearches, m.keys, m.fractions], [1, 1, FRACTION_BUDGET]);
    const a = new ReplayWork();
    assert.equal(run(h("K"), REPLAY_LIMITS, a), "invalid-evaluation");
    assert.deepEqual([a.nameSearches, a.keys, a.fractions], [1, 1, FRACTION_BUDGET]);
    // With room for the unit, the present earlier name reaches the order check and fails there.
    const roomy = evaluationHex(spec({
      revisions: [["L", "01"], ["M", "01"]],
      requests: [{ ...TWO_REQUEST, name: "M" }, { ...TWO_REQUEST, name: "L", index: "incoming", key: pair(INCOMING_T.t, incomingKey({ target: tg.num(1, 2) })) }],
    }));
    assert.equal(run(roomy), "invalid-evaluation");
  });

  test("an earlier request name can lie on either side of the revision search midpoint", () => {
    const prefix = "é".repeat(128);
    const names = ["a", "ab", "ac", "d", "e", "j", "k", "z"].map((s) => prefix + s);
    for (const name of [...names.slice(0, -1), prefix, prefix + "aa", prefix + "b", prefix + "y"]) {
      const h = evaluationHex(spec({
        revisions: names.map((n) => [n, "01"]),
        context: numberContext([512, 512], [512, 512], [512, 512], [512, 512]),
        requests: [{ ...TWO_REQUEST, name: prefix + "z" }, { ...TWO_REQUEST, name, index: "incoming", key: targetKey(1n, 2n) }],
      }));
      const meter = new ReplayWork();
      const present = names.includes(name);
      assert.equal(run(h, REPLAY_LIMITS, meter), present ? "limit" : "invalid-evaluation");
      assert.deepEqual([meter.nameSearches, meter.pairScans], [1, present ? 3 : 2]);
    }
  });

  test("the Number comparison guard in a context Set: 1,024 × 1,024 width units fit, 1,025 × 1,025 stop", () => {
    const setCtx = (n: bigint, d: bigint) => pair(ar("0e", ar(ar(tx("s"), ar("0d", "01")))), ar(ar(ar("01", int(d)), ar(int(n), "01"))));
    const D = (1n << 8184n) + 1n;
    assert.equal(run(evaluationHex(spec({ context: setCtx(1n << 8184n, D) }))), "decodes");
    assert.equal(run(evaluationHex(spec({ context: setCtx(1n << 8192n, (1n << 8192n) + 1n) }))), "limit");
  });
});

// ---------------------------------------------------------------------------------------------

describe("repeated calls after stops, and linear counts", () => {
  test("a meter reused across a stop, a refusal and a success: fresh allowances, accumulated counts", () => {
    const m = new ReplayWork();
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: [G, ...issuers(1_024, 0xe0000)] }] })), REPLAY_LIMITS, m), "limit");
    assert.equal(run(evaluationHex(spec({ requests: [{ ...TWO_REQUEST, authorities: [] }] })), REPLAY_LIMITS, m), "invalid-evaluation");
    assert.equal(run(E2, REPLAY_LIMITS, m), "decodes");
    assert.equal(run(R2, REPLAY_LIMITS, m, "replay"), "decodes");
    assert.deepEqual([m.items, m.evaluations, m.replays, m.hashes, m.hashedOctets], [4, 3, 1, 2, 577 + 98]);
    // Sequence heads: revisions, requests, the oversized list (3); revisions, requests, the empty
    // list (3); E2's four lists (4).
    assert.equal(m.sequences, 3 + 3 + 4);
    // Digest fields: one invocation each, then E2's three authority fields, then R2's two.
    assert.equal(m.digests, 1 + 1 + (1 + 3) + 2);
  });

  test("long shared prefixes, repeated names, long keys and a long revision scale linearly", () => {
    const counts = (n: number, len: number) => {
      const prefix = "p".repeat(len);
      const revisions = range(n).map((i) => [prefix + i.toString().padStart(4, "0"), "01"] as const);
      // Each name requested twice under two keys; the cursor stays on a repeated name.
      const requests = revisions.flatMap(([name]) => [0, 1].map((k) => ({ ...TWO_REQUEST, name, key: bodyKey(k) })));
      const h = evaluationHex(spec({ revisions, requests }));
      const m = new ReplayWork();
      assert.equal(run(h, REPLAY_LIMITS, m), "decodes");
      return { octets: h.length / 2, m };
    };
    const a = counts(100, 1000);
    const b = counts(200, 1000);
    assert.equal(a.m.revisionComparisons, 99);
    assert.equal(b.m.revisionComparisons, 199);
    // Each adjacent revision comparison reads the shared prefix and the differing digit.
    assert.ok(b.m.revisionOctets <= 2 * a.m.revisionOctets + 1010);
    // Name steps: one per request found at the cursor, plus one per revision passed.
    assert.equal(a.m.nameSteps, 200 + 99);
    assert.equal(b.m.nameSteps, 400 + 199);
    assert.ok(b.m.nameOctets <= 2 * a.m.nameOctets + 2 * 1010);
    assert.deepEqual([a.m.nameSearches, b.m.nameSearches], [0, 0]);
    assert.equal(b.m.tripleComparisons, 2 * a.m.tripleComparisons + 1);
    assert.ok(b.m.framedOctets <= 2 * b.octets);
    // A long revision is retained as a view: copied once with the input, never per use.
    const long = "ab".repeat(1_000_000);
    const h = evaluationHex(spec({ revisions: [["L", long]], requests: range(1_000).map((i) => ({ ...TWO_REQUEST, key: bodyKey(i) })) }));
    const m = new ReplayWork();
    const e = item(h, "evaluation", undefined, m);
    assert.ok(m.copiedOctets >= h.length / 2 && m.copiedOctets < h.length / 2 + 100_000);
    assert.equal(evaluationRequest(e, 999).revision, 0);
    assert.equal(evaluationRevision(e, 0).revision.length, 1_000_000);
    // Equal key spans compared octet by octet through the first difference only.
    assert.ok(m.tripleOctets < 1_000 * 64);
    assert.equal(evaluationRequest(e, 0).key !== evaluationRequest(e, 1).key, true);
    assert.equal(hex(replayItemDigest(e)), sha(h));
  });

  test("a hostile count in a short framed input stops before allocation; a huge declared count fails framing", () => {
    // A declared revision count of 2^32 in a short input is not framed.
    const items = evaluationItems(TWO_SPEC);
    assert.equal(run("88" + items.slice(0, 4).join("") + "9b0000000100000000"), "invalid-encoding");
    // 17,409 one-octet entries are framed; the count crosses before any entry is read.
    const m = new ReplayWork();
    const over = "88" + items.slice(0, 4).join("") + hd(4, 17_409) + "f6".repeat(17_409) + items.slice(5).join("");
    assert.equal(run(over, REPLAY_LIMITS, m), "limit");
    assert.deepEqual([m.revisions, m.sequences], [0, 1]);
    // The same list of 17,408 nulls: the first entry is refused.
    assert.equal(run("88" + items.slice(0, 4).join("") + hd(4, 17_408) + "f6".repeat(17_408) + items.slice(5).join("")), "invalid-evaluation");
  });
});
