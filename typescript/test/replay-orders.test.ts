// Slice 4.16 (docs/alg2/4-16-replay-reader.md), evidence 3: vectors/alg2/replay.md §§6–7, the
// orders, names, keys and proof shapes of an evaluation, and adjacent phases. Every item is built
// by the hand encoder of ./replay-fixture.ts and every expected outcome, count and concatenation is
// derived from the text before the witness reads anything.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeReplayItem, evaluationAuthentication, evaluationRequest, ReplayWork } from "../src/replay.ts";
import {
  ALL_KEY, ALL_KEY_T, AUTHOR_KEY_T, authorKey, INCOMING_T, incomingKey, LOCATION_KEY_T, locationKey, opt, rec, SEED_K, signBy, tg,
} from "./hand.ts";
import {
  ar, BODY_KEY, bs, hd, J, decoded, evaluationHex, evaluationItems, G, HA, hex, K, O_BODY, O_REF, outcome, pair, rebuild, replayHex, REPLAY, sevenGrid,
  SEVEN, SHORT, SIX, SIX_REQUESTS, SIX_SPEC, sha, TWO, TWO_REQUEST, TWO_SPEC, tx, unhex, X, Y, Y3, Y8, type EvaluationSpec, type Request,
} from "./replay-fixture.ts";
import { MIXED_KEYS } from "./basis-fixture.ts";

const measure = (h: string) => [unhex(h).length, sha(h)] as const;
const swap = <T>(xs: readonly T[], i: number) => xs.map((x, j) => (j === i ? xs[i + 1]! : j === i + 1 ? xs[i]! : x));
const one = (over: Partial<Request>, revisions: EvaluationSpec["revisions"] = [["L", "01"]]) =>
  evaluationHex({ ...TWO_SPEC, revisions, requests: [{ ...TWO_REQUEST, ...over }] });

describe("§6: what orders the requests?", () => {
  test("the five revisions and thirteen triples decode at the published digest; issuers before observers", () => {
    const h = evaluationHex(SIX_SPEC);
    assert.deepEqual(measure(h), [SIX.octets, SIX.digest]);
    const e = decoded("evaluation", h, SIX.digest);
    assert.equal(rebuild(e), h);
    // Names link to their revisions: "aa" at 1 for the first twelve, "z" at 2 for the last.
    assert.deepEqual(Array.from({ length: 13 }, (_, i) => evaluationRequest(e, i).revision), [...Array(12).fill(1), 2]);
    assert.deepEqual(Array.from({ length: 13 }, (_, i) => evaluationRequest(e, i).strict), Array.from({ length: 13 }, (_, i) => i % 2 === 0));
    // [H, G]: J's issuer octets 3d… before K's d7…, although the observers run K then J.
    const a = evaluationRequest(e, 0).authorities;
    assert.deepEqual(a.map((x) => [hex(x.issuer), hex(x.observer)]), [[HA[0], HA[1]], [G[0], G[1]]]);
  });

  test("reversing the last two revisions or exchanging any two adjacent requests is invalid-evaluation", () => {
    const revs = SIX_SPEC.revisions;
    assert.equal(outcome("evaluation", evaluationHex({ ...SIX_SPEC, revisions: swap(revs, 3) })), "invalid-evaluation");
    for (let i = 0; i < 12; i += 1) {
      assert.equal(outcome("evaluation", evaluationHex({ ...SIX_SPEC, requests: swap(SIX_REQUESTS, i) })), "invalid-evaluation", `swap ${i}`);
    }
  });

  test("a repeated triple fails even with strict false and another roster", () => {
    const repeated = [...SIX_REQUESTS.slice(0, 3), { ...SIX_REQUESTS[2]!, strict: "f4", authorities: [G] }, ...SIX_REQUESTS.slice(3)];
    assert.equal(outcome("evaluation", evaluationHex({ ...SIX_SPEC, requests: repeated })), "invalid-evaluation");
  });

  test("the last name U+10000 decodes at 3,730 octets; without that revision it fails", () => {
    const requests = SIX_REQUESTS.map((q, i) => (i === 12 ? { ...q, name: "\u{10000}" } : q));
    const h = evaluationHex({ ...SIX_SPEC, requests });
    assert.deepEqual(measure(h), [SIX.last.octets, SIX.last.digest]);
    const e = decoded("evaluation", h, SIX.last.digest);
    assert.equal(evaluationRequest(e, 12).revision, 4);
    assert.equal(outcome("evaluation", evaluationHex({ ...SIX_SPEC, revisions: SIX_SPEC.revisions.slice(0, 4), requests })), "invalid-evaluation");
  });
});

describe("names: Text order, membership, near names, prefixes, U+FEFF and é", () => {
  const cases: [string, EvaluationSpec["revisions"], string, string][] = [
    ["an empty name, present", [["", "01"], ["L", "01"]], "", "decodes"],
    ["an empty name, absent", [["L", "01"]], "", "invalid-evaluation"],
    ["a near name differing in the last octet", [["La", "01"]], "Lb", "invalid-evaluation"],
    ["a proper prefix of a revision name", [["LL", "01"]], "L", "invalid-evaluation"],
    ["a revision name that is a proper prefix", [["L", "01"]], "LL", "invalid-evaluation"],
    ["the prefix first, then the longer name", [["L", "01"], ["LL", "01"]], "LL", "decodes"],
    ["U+FEFF kept in the revision only", [["\u{FEFF}L", "01"]], "L", "invalid-evaluation"],
    ["U+FEFF kept in the request only", [["L", "01"]], "\u{FEFF}L", "invalid-evaluation"],
    ["U+FEFF on both", [["\u{FEFF}L", "01"]], "\u{FEFF}L", "decodes"],
    ["é precomposed against decomposed", [["\u{E9}", "01"]], "e\u{301}", "invalid-evaluation"],
    ["é decomposed against precomposed", [["e\u{301}", "01"]], "\u{E9}", "invalid-evaluation"],
    ["both spellings as distinct revisions, decomposed first by UTF-8", [["e\u{301}", "01"], ["\u{E9}", "02"]], "\u{E9}", "decodes"],
    ["both spellings in UTF-16 order instead", [["\u{E9}", "02"], ["e\u{301}", "01"]], "\u{E9}", "invalid-evaluation"],
    ["U+E000 before U+10000 by UTF-8", [["\u{E000}", "01"], ["\u{10000}", "01"]], "\u{10000}", "decodes"],
    ["U+10000 before U+E000 by UTF-16", [["\u{10000}", "01"], ["\u{E000}", "01"]], "\u{10000}", "invalid-evaluation"],
    ["equal revisions under different names", [["L", "01"], ["M", "01"]], "M", "decodes"],
    ["an empty revision", [["L", ""]], "L", "invalid-evaluation"],
  ];
  for (const [what, revisions, name, want] of cases) {
    test(what, () => assert.equal(outcome("evaluation", one({ name }, revisions)), want));
  }

  test("revision fields that are not Text and Bstr, and entries of the wrong arity", () => {
    const base = evaluationItems(TWO_SPEC);
    const at4 = (h: string) => ar(...base.map((x, i) => (i === 4 ? h : x)));
    for (const bad of [ar(ar(tx("L"), "01")), ar(ar(bs("4c"), bs("01"))), ar(ar(tx("L"))), ar(ar(tx("L"), bs("01"), "f6")), "f6"]) {
      assert.equal(outcome("evaluation", at4(bad)), "invalid-evaluation", bad);
    }
  });

  test("the link is to the exact name's position, never the first revision", () => {
    const h = evaluationHex({
      ...TWO_SPEC, revisions: [["A", "01"], ["L", "02"], ["M", "01"]],
      requests: [{ ...TWO_REQUEST, name: "L" }, { ...TWO_REQUEST, name: "M" }],
    });
    const e = decoded("evaluation", h);
    assert.deepEqual([evaluationRequest(e, 0).revision, evaluationRequest(e, 1).revision], [1, 2]);
  });
});

describe("keys: each schema valid and malformed; the strict flag", () => {
  /** [index, a valid key pair, malformed pairs] for the ten schemas of the seven indexes. */
  const ref = (h: string) => tg.ref(h);
  const schemas: [string, string, string[]][] = [
    ["all", pair(ALL_KEY_T, ALL_KEY), [pair(rec(["x", "02"]), ar(tx("x"))), pair("02", tx("x"))]],
    ["author", pair(AUTHOR_KEY_T, authorKey(K)), [pair(rec(["author", "06"]), ar(bs(K))), pair(AUTHOR_KEY_T, ar(bs(K.slice(2))))]],
    ["body", BODY_KEY, [pair(rec(["ref", "07"]), ar(bs(O_REF))), pair(rec(["ref", "06"], ["x", "00"]), ar(bs(O_REF), "f5"))]],
    ["incoming", pair(INCOMING_T.t, incomingKey({ target: ref(O_REF) })), [pair(rec(["target", "06"]), ar(bs(O_REF))), pair(rec(["role", "02"]), ar(tx("r")))]],
    ["incoming", pair(INCOMING_T.rt, incomingKey({ role: "r", target: ref(O_REF) })), [pair(rec(["role", "03"], ["target", "0a"]), ar(ar(tx("x"), bs("")), ref(O_REF)))]],
    ["incoming", pair(INCOMING_T.ct, incomingKey({ context: null, target: ref(O_REF) })), [pair(rec(["context", "02"], ["target", "0a"]), ar(tx("c"), ref(O_REF)))]],
    ["incoming", pair(INCOMING_T.crt, incomingKey({ context: "c", role: "r", target: ref(O_REF) })), [pair(rec(["context", opt("03")], ["role", "02"], ["target", "0a"]), ar("80", tx("r"), ref(O_REF)))]],
    ["location", pair(LOCATION_KEY_T, locationKey("l", "s")), [pair(rec(["locator", "02"]), ar(tx("l"))), pair(rec(["locator", "02"], ["scheme", "03"]), ar(tx("l"), ar(tx("s"), bs(""))))]],
    ["pointers", BODY_KEY, [pair(AUTHOR_KEY_T, authorKey(K)), pair(rec(["ref", "06"]), ar(bs("00")))]],
    ["proof", BODY_KEY, [pair(INCOMING_T.t, incomingKey({ target: ref(O_REF) })), pair(rec(["ref", "06"]), "80")]],
  ];

  test("ten valid schemas decode; each malformed variant is invalid-evaluation", () => {
    for (const [index, key, bad] of schemas) {
      assert.equal(outcome("evaluation", one({ index, key })), "decodes", `${index} ${key}`);
      for (const k of bad) {
        assert.equal(outcome("evaluation", one({ index, key: k })), "invalid-evaluation", `${index} ${k}`);
        // A probe's key gets the same checks.
        assert.equal(outcome("evaluation", one({ index, key: k, strict: "f4" })), "invalid-evaluation", `probe ${index} ${k}`);
      }
    }
    // An unknown index and a key under another index's schema.
    assert.equal(outcome("evaluation", one({ index: "bodies" })), "invalid-evaluation");
    assert.equal(outcome("evaluation", one({ index: "author", key: BODY_KEY })), "invalid-evaluation");
    // Every key of Mixed decodes under its index.
    for (const [index, keyT, key] of MIXED_KEYS) assert.equal(outcome("evaluation", one({ index, key: pair(keyT, key) })), "decodes", index);
  });

  test("keys order by complete encoded octets, never by typed value; schemas may cross", () => {
    // Positions 3 and 4 of Mixed: target "z" (62 7a) before "aa" (62 61 61)? No: 61 before 62.
    const k3 = pair(INCOMING_T.t, incomingKey({ target: tg.text("z") }));
    const k4 = pair(INCOMING_T.t, incomingKey({ target: tg.text("aa") }));
    const two = (a: string, b: string) => evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_REQUEST, index: "incoming", key: a }, { ...TWO_REQUEST, index: "incoming", key: b }] });
    assert.equal(outcome("evaluation", two(k3, k4)), "decodes");
    assert.equal(outcome("evaluation", two(k4, k3)), "invalid-evaluation");
    // A role key and a context key of the same index cross schemas by octets (64 before 67).
    const k5 = pair(INCOMING_T.rt, incomingKey({ role: "r", target: tg.text("z") }));
    const k6 = pair(INCOMING_T.ct, incomingKey({ context: null, target: tg.text("z") }));
    assert.equal(outcome("evaluation", two(k5, k6)), "decodes");
    assert.equal(outcome("evaluation", two(k6, k5)), "invalid-evaluation");
  });

  test("strict is a Boolean even for the empty key record; a changed flag or roster cannot excuse a repeat", () => {
    for (const s of ["01", "00", "f6", tx("true")]) assert.equal(outcome("evaluation", one({ strict: s })), "invalid-evaluation", s);
    assert.equal(outcome("evaluation", one({ index: "all", key: pair(ALL_KEY_T, ALL_KEY), strict: "01" })), "invalid-evaluation");
    assert.equal(outcome("evaluation", one({ index: "all", key: pair(ALL_KEY_T, ALL_KEY), strict: "f4" })), "decodes");
    const twice = evaluationHex({ ...TWO_SPEC, requests: [TWO_REQUEST, { ...TWO_REQUEST, strict: "f4", authorities: [HA, G] }] });
    assert.equal(outcome("evaluation", twice), "invalid-evaluation");
  });

  test("request entries of the wrong arity or field type", () => {
    const base = evaluationItems(TWO_SPEC);
    const at6 = (h: string) => ar(...base.map((x, i) => (i === 6 ? h : x)));
    const q = TWO_REQUEST;
    const fields = [tx(q.name), tx(q.index), q.key, q.strict, ar(ar(bs(G[0]), bs(G[1]), bs(G[2])))];
    for (const bad of [ar(ar(...fields.slice(0, 4))), ar(ar(...fields, "f6")), ar(ar(bs("4c"), ...fields.slice(1))), ar(ar(fields[0]!, bs("626f6479"), ...fields.slice(2)))]) {
      assert.equal(outcome("evaluation", at6(bad)), "invalid-evaluation");
    }
  });
});

describe("authorities and proofs", () => {
  test("issuers strictly increase per request; observers and pins may repeat; each request has its own order", () => {
    const other = "11".repeat(32);
    assert.equal(outcome("evaluation", one({ authorities: [G, [K, J, other]] })), "invalid-evaluation");
    assert.equal(outcome("evaluation", one({ authorities: [[J, J, O_REF], [K, J, O_REF]] })), "decodes");
    assert.equal(outcome("evaluation", one({ authorities: [G, HA] })), "invalid-evaluation");
    // Each request its own order: [H, G] then [G] under a later triple.
    const h = evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_REQUEST, authorities: [HA, G] }, { ...TWO_REQUEST, index: "proof", authorities: [G] }] });
    assert.equal(outcome("evaluation", h), "decodes");
    // Triples of the wrong arity or with a 31-octet field; a spoke flag does not travel here.
    const base = evaluationItems(TWO_SPEC);
    const withAuthority = (a: string) => ar(...base.map((x, i) => (i === 6 ? ar(ar(tx("L"), tx("body"), BODY_KEY, "f5", ar(a))) : x)));
    for (const bad of [ar(bs(K), bs(J)), ar(bs(K), bs(J), bs(O_REF), "f5"), ar(bs(K), bs(J), bs(O_REF.slice(2))), ar(bs(K), "f5", bs(O_REF)), ar(ar(bs(K), "f5"), bs(J), bs(O_REF))]) {
      assert.equal(outcome("evaluation", withAuthority(bad)), "invalid-evaluation", bad);
    }
    assert.equal(outcome("evaluation", withAuthority(ar(bs(K), bs(J), bs(O_REF)))), "decodes");
  });

  test("equal signer and Ref: the last octet decides; two signers for one Ref; a co-signature is shape only", () => {
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [Y, Y8, X] })), "decodes");
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [Y8, Y, X] })), "invalid-evaluation");
    const e = decoded("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [Y, Y8] }));
    const [a, b] = [evaluationAuthentication(e, 0), evaluationAuthentication(e, 1)];
    assert.deepEqual([hex(a.signer), hex(a.ref)], [hex(b.signer), hex(b.ref)]);
    assert.notEqual(hex(a.signature), hex(b.signature));
    // K's co-signature of O: the same Ref, another signer, ordered by its signer octets after J's.
    const cosign = signBy(SEED_K, O_BODY);
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [Y, cosign] })), "decodes");
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [cosign, Y] })), "invalid-evaluation");
  });

  test("altered proof domains, profiles, generations, arities and field lengths, even at 167 octets", () => {
    const head = (domain: string, gen: string, profile: string, count = 6) => hd(4, count) + tx(domain) + gen + tx(profile);
    const [k, r, s] = [Y.slice(70, 134), Y.slice(138, 202), Y.slice(206)];
    assert.equal(Y, head("rhizomatic.signature", "02", "preview.1") + bs(k) + bs(r) + bs(s));
    const variants: [string, string][] = [
      ["domain", head("rhizomatic.signaturf", "02", "preview.1") + bs(k) + bs(r) + bs(s)],
      ["assertion domain", head("rhizomatic.assertion", "02", "preview.1") + bs(k) + bs(r) + bs(s)],
      ["profile", head("rhizomatic.signature", "02", "preview.2") + bs(k) + bs(r) + bs(s)],
      ["generation 3", Y3],
      ["seven fields", head("rhizomatic.signature", "02", "preview.1", 7) + bs(k) + bs(r) + bs(s.slice(0, -2)) + "40"],
      ["five fields", head("rhizomatic.signature", "02", "preview.1", 5) + bs(k) + bs(r + s + "0000")],
      ["31 and 33", head("rhizomatic.signature", "02", "preview.1") + bs(k.slice(0, -2)) + bs(r + "00") + bs(s)],
      ["65-octet signature", head("rhizomatic.signature", "02", "preview.1") + bs(k) + bs(r.slice(0, -2)) + bs(s + "00")],
      ["a Text signature", head("rhizomatic.signature", "02", "preview.1") + bs(k) + bs(r) + "7840" + "61".repeat(64)],
      ["not one item: 9f", "9f" + Y.slice(2)],
      ["a trailing item inside", head("rhizomatic.signature", "02", "preview.1") + bs(k) + bs(r) + bs(s.slice(0, -2)) + "f6"],
    ];
    for (const [what, p] of variants) {
      assert.equal(unhex(p).length, 167, what);
      assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [p] })), "invalid-evaluation", what);
    }
    // The inner unsupported generation stays invalid-evaluation, never unsupported.
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [Y3] })), "invalid-evaluation");
    // Lengths 166 and 168 are refused before the contents are opened.
    for (const p of [SHORT, Y + "00"]) {
      const m = new ReplayWork();
      const d = decodeReplayItem("evaluation", unhex(evaluationHex({ ...TWO_SPEC, authentications: [p] })), undefined, m);
      assert.deepEqual([d.ok ? "" : d.reason, m.proofShapes, m.proofScans], ["invalid-evaluation", 0, 0]);
    }
  });

  test("malformed outer framing against malformed contents", () => {
    const h = evaluationHex(TWO_SPEC);
    // A Bstr header claiming more octets than remain: the whole item is not framed.
    const at = h.indexOf("58a7" + X);
    const outer = h.slice(0, at) + "58a8" + h.slice(at + 4);
    assert.equal(outcome("evaluation", outer), "invalid-encoding");
    // Indefinite length inside a Bstr: the outer item is framed, the contents are not.
    const inner = h.replace("58a7" + X, "58a7" + "9f" + X.slice(2));
    assert.equal(outcome("evaluation", inner), "invalid-evaluation");
    // The same 9f outside a Bstr breaks the outer framing.
    assert.equal(outcome("evaluation", h.replace("58a7" + X, "9f" + X.slice(2))), "invalid-encoding");
  });
});

describe("Replay: five fields and two digests", () => {
  test("equal digests and zero octets throughout decode; other shapes are invalid-replay", () => {
    const d = TWO.evaluation.digest;
    for (const [e, b] of [[d, d], ["00".repeat(32), "00".repeat(32)]] as const) {
      const h = replayHex(e, b);
      assert.equal(rebuild(decoded("replay", h)), h);
    }
    const prefix = [tx(REPLAY), "02", tx("preview.1")];
    for (const bad of [
      ar(...prefix, bs(d)), ar(...prefix, bs(d), bs(d), bs(d)), ar(...prefix, bs(d + "00"), bs(d)), ar(...prefix, bs(d), tx("x")),
      ar(...prefix, ar(bs(d)), bs(d)), ar(...prefix, bs(""), bs(d)),
    ]) assert.equal(outcome("replay", bad), "invalid-replay", bad);
    // The evaluation domain under the Replay reader, and the reverse.
    assert.equal(outcome("replay", evaluationHex(TWO_SPEC)), "invalid-encoding");
    assert.equal(outcome("evaluation", replayHex(d, d)), "invalid-encoding");
  });

  test("the two digests keep their positions: evaluation then Basis", () => {
    const r = decoded("replay", replayHex(TWO.evaluation.digest, TWO.basis));
    const swapped = decoded("replay", replayHex(TWO.basis, TWO.evaluation.digest));
    assert.notEqual(sha(replayHex(TWO.evaluation.digest, TWO.basis)), sha(replayHex(TWO.basis, TWO.evaluation.digest)));
    assert.equal(rebuild(r), replayHex(TWO.evaluation.digest, TWO.basis));
    assert.equal(rebuild(swapped), replayHex(TWO.basis, TWO.evaluation.digest));
  });
});

describe("adjacent phases in conflict, and hash counts", () => {
  const h = evaluationHex(TWO_SPEC);
  const items = evaluationItems(TWO_SPEC);
  const withItems = (over: Record<number, string>) => ar(...items.map((x, i) => over[i] ?? x));
  const cases: [string, string, string | undefined, string, number][] = [
    ["truncated and another domain", h.slice(0, -2).replace(tx("rhizomatic.evaluation"), tx("rhizomatic.evaluatioN")), undefined, "invalid-encoding", 0],
    ["another domain and generation 3", withItems({ 0: tx("rhizomatic.replay"), 1: "03" }), undefined, "invalid-encoding", 0],
    ["generation 3 and a bad shape", withItems({ 1: "03", 4: "f6" }), undefined, "unsupported", 0],
    ["profile preview.2 and nine fields", ar(...items.map((x, i) => (i === 2 ? tx("preview.2") : x)), "f6"), undefined, "unsupported", 0],
    ["generation as Text", withItems({ 1: tx("2") }), undefined, "unsupported", 0],
    ["seven fields under the right profile", ar(...items.slice(0, 7)), undefined, "invalid-evaluation", 0],
    ["a bad shape and a wrong digest", withItems({ 4: "f6" }), "00".repeat(32), "invalid-evaluation", 0],
    ["a good shape and a wrong last digest octet", h, TWO.evaluation.digest.slice(0, -2) + "4b", "address-mismatch", 1],
    ["a good shape and its digest", h, TWO.evaluation.digest, "decodes", 1],
  ];
  for (const [what, x, expected, want, hashes] of cases) {
    test(what, () => {
      const m = new ReplayWork();
      const d = decodeReplayItem("evaluation", unhex(x), expected === undefined ? undefined : unhex(expected), m);
      assert.deepEqual([d.ok ? "decodes" : d.reason, m.hashes], [want, hashes]);
      if (!d.ok) assert.deepEqual(Object.keys(d), ["ok", "reason"]);
    });
  }
});

describe("§7: two proofs with the same signer and Ref", () => {
  test("3,888 evaluations: each outcome individually, both concatenations, one hash per accepted item", () => {
    const all: string[] = [];
    const accepted: string[] = [];
    const m = new ReplayWork();
    let refused = 0;
    for (const g of sevenGrid()) {
      all.push(g.hex);
      const d = decodeReplayItem("evaluation", unhex(g.hex), undefined, m);
      assert.equal(d.ok, g.passes, g.choice.join(","));
      if (d.ok) {
        accepted.push(g.hex);
        assert.equal(rebuild(d.item), g.hex, g.choice.join(","));
      } else {
        refused += 1;
        assert.equal(d.reason, "invalid-evaluation", g.choice.join(","));
      }
    }
    assert.deepEqual([all.length, unhex(all.join("")).length, sha(all.join(""))], [SEVEN.all.count, SEVEN.all.octets, SEVEN.all.digest]);
    assert.deepEqual([accepted.length, unhex(accepted.join("")).length, sha(accepted.join(""))], [SEVEN.decoded.count, SEVEN.decoded.octets, SEVEN.decoded.digest]);
    assert.deepEqual([m.items, m.hashes, m.hashedOctets, refused], [3888, 180, SEVEN.decoded.octets, 3708]);
  });

  test("the tuple context has a valid type but no named fields; the bare flag decodes", () => {
    const tuple = pair(ar("0f", ar("00")), ar("f5"));
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, context: tuple })), "invalid-evaluation");
    const bare = pair(ar("0e", ar(ar(tx("reviewed"), "00"))), ar("f5"));
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, context: bare })), "decodes");
    // h'ff' under application/cbor stays opaque Bytes.
    const ff = pair(ar("0e", ar(ar(tx("reviewed"), "03"))), ar(ar(tx("application/cbor"), bs("ff"))));
    assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, context: ff })), "decodes");
    // A context that is no pair, a scalar, a Set of records, or a pair with a bad payload.
    for (const bad of ["f6", pair("00", "f5"), pair(ar("0d", ar("0e", "80")), "80"), pair(ar("0e", ar(ar(tx("reviewed"), "00"))), ar("01")), ar(ar("0e", "80"))]) {
      assert.equal(outcome("evaluation", evaluationHex({ ...TWO_SPEC, context: bad })), "invalid-evaluation", bad);
    }
  });
});
