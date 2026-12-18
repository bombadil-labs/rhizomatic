// Slice 4.16 (docs/alg2/4-16-replay-reader.md), evidence 1: vectors/alg2/replay.md §§1–4 and
// files §2. Every expected item is assembled by the hand encoder of ./replay-fixture.ts from the
// text's fields and compared with the published hex, lengths and digests before the witness reads
// it. Each accepted item is rebuilt from the witness's inspection by the same hand encoder.
//
// The opening questions of the brief, answered from the text and the committed fixtures:
// - Which of 42 proofs names the archive observation at n? Request 4 of the withdrawal evaluation
//   asks A's incoming negates at n. Its sole authority pins J's observation af3f05…; the proof whose
//   signer is J and whose Ref is that pin is authentication 14 (./replay-handoff.test.ts). Request
//   12 asks M the same key; its pin is matched at 13. The matches come in the opposite order.
// - Can two proofs that share their first 166 octets both travel? Yes. Y and Y8 differ only in
//   the last signature octet. [Y, Y8, X] decodes: the last octet decides their order and neither is
//   merged with the other. Whether either signature holds is not decided here (./replay-orders.test.ts).
// - If the reported Basis changes but both results and the evaluation stay fixed, which bytes tell
//   the recipient? Only the Replay item's last field, the Basis digest at offsets 66–97. The two
//   Replay items first differ at offset 66; the evaluation is the same item and both Basis items
//   project to the same Candidates and Answer (./replay-handoff.test.ts).

import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { describe, test } from "node:test";
import {
  decodeReplayItem, evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationInvocation, evaluationRequest,
  evaluationRequests, evaluationRevision, evaluationRevisions, replayBasis, replayEvaluation, replayItemBytes, replayItemDigest,
  replayItemKind, replayItemLength, ReplayWork,
} from "../src/replay.ts";
import { inspectValue } from "../src/value.ts";
import {
  ar, bs, BODY_KEY, C_REF, clean, decoded, evaluationHex, evaluationItems, fileMembers, filesFile, G, hex, inspectedSpec, J, K,
  O_REF, ONE, ONE_EVALUATION_PUBLISHED, ONE_REPLAY_PUBLISHED, ONE_SPEC, outcome, pair, rebuild, replayHex, sha, TWO,
  TWO_EVALUATION_PUBLISHED, TWO_REPLAY_PUBLISHED, TWO_REQUEST, TWO_SPEC, tx, unhex, X, Y,
} from "./replay-fixture.ts";
import { message, proofOf } from "./hand.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";

const measure = (h: string) => [unhex(h).length, sha(h)] as const;
const E1 = evaluationHex(ONE_SPEC);
const R1 = replayHex(sha(E1), ONE.basis);
const E2 = evaluationHex(TWO_SPEC);
const R2 = replayHex(sha(E2), TWO.basis);

describe("§§1–2 by hand, then read", () => {
  test("the hand encoder reproduces both literal blocks per domain and every digest", () => {
    assert.equal(E1, clean(ONE_EVALUATION_PUBLISHED));
    assert.deepEqual(measure(E1), [ONE.evaluation.octets, ONE.evaluation.digest]);
    assert.equal(R1, clean(ONE_REPLAY_PUBLISHED));
    assert.deepEqual(measure(R1), [ONE.replay.octets, ONE.replay.digest]);
    assert.equal(E2, clean(TWO_EVALUATION_PUBLISHED));
    assert.deepEqual(measure(E2), [TWO.evaluation.octets, TWO.evaluation.digest]);
    assert.equal(R2, clean(TWO_REPLAY_PUBLISHED));
    assert.deepEqual(measure(R2), [TWO.replay.octets, TWO.replay.digest]);
    // The two proofs inside their 58 a7 Bstrs: O by J, then C by K.
    assert.deepEqual([sha(Y), sha(X)], [TWO.proofs.Y, TWO.proofs.X]);
    assert.equal(E2.includes("58a7" + Y + "58a7" + X), true);
  });

  test("§1 reads with its digest: no sources, three empty sequences, the empty context", () => {
    const e = decoded("evaluation", E1, ONE.evaluation.digest);
    assert.deepEqual([replayItemKind(e), replayItemLength(e), hex(replayItemDigest(e)), hex(replayItemBytes(e))], ["evaluation", 76, ONE.evaluation.digest, E1]);
    assert.equal(hex(evaluationInvocation(e)), ONE.invocation);
    assert.deepEqual([evaluationRevisions(e), evaluationRequests(e), evaluationAuthentications(e)], [0, 0, 0]);
    assert.deepEqual(inspectValue(evaluationContext(e)), { type: { kind: "record", fields: [] }, value: [] });
    assert.equal(rebuild(e), E1);
    const r = decoded("replay", R1, ONE.replay.digest);
    assert.deepEqual([replayItemKind(r), hex(replayEvaluation(r)), hex(replayBasis(r))], ["replay", ONE.evaluation.digest, ONE.basis]);
    assert.equal(rebuild(r), R1);
  });

  test("§2 reads with its digest: the revision link, the strict body read, G and both proofs", () => {
    const e = decoded("evaluation", E2, TWO.evaluation.digest);
    assert.equal(rebuild(e), E2);
    assert.deepEqual(inspectedSpec(e), { ...TWO_SPEC, requests: [{ ...TWO_REQUEST, authorities: [G] }] });
    assert.deepEqual(evaluationRevision(e, 0), { name: "L", revision: unhex("01") });
    const q = evaluationRequest(e, 0);
    assert.deepEqual([q.name, q.revision, q.index, q.strict], ["L", 0, "body", true]);
    assert.deepEqual(q.authorities, [{ issuer: unhex(K), observer: unhex(J), observation: unhex(O_REF) }]);
    // O's proof sorts first: J begins with 3d, K with d7. Each proof carries its own signer and Ref.
    const [y, x] = [evaluationAuthentication(e, 0), evaluationAuthentication(e, 1)];
    assert.deepEqual([hex(y.proof), hex(y.signer), hex(y.ref)], [Y, J, O_REF]);
    assert.deepEqual([hex(x.proof), hex(x.signer), hex(x.ref)], [X, K, C_REF]);
    assert.equal(hex(y.signature), Y.slice(-128));
    const r = decoded("replay", R2, TWO.replay.digest);
    assert.deepEqual([hex(replayEvaluation(r)), hex(replayBasis(r))], [TWO.evaluation.digest, TWO.basis]);
  });

  test("files §2: both exports carry exactly these evaluation and Replay members, Replay first", () => {
    for (const [name, e, r, headers] of [
      ["filter.cbor", E1, R1, ["5862", "584c"]], ["read.cbor", E2, R2, ["5862", "590241"]],
    ] as const) {
      const ms = fileMembers(filesFile(name));
      assert.deepEqual([hex(ms[0]!.member), ms[0]!.header], [r, headers[0]], name);
      const at = ms.findIndex((m) => hex(m.member) === e);
      assert.equal(ms[at]!.header, headers[1], name);
      assert.equal(hex(replayItemBytes(decoded("evaluation", ms[at]!.member, sha(e)))), e);
      assert.equal(hex(replayItemBytes(decoded("replay", ms[0]!.member, sha(r)))), r);
    }
  });
});

describe("§4: standalone versus checked", () => {
  const items = evaluationItems(TWO_SPEC);
  const withItem = (i: number, h: string, all = items) => ar(...all.map((x, j) => (j === i ? h : x)));
  const gen3 = withItem(1, "03");

  test("each standalone row by hand", () => {
    const rows: [string, string, string, string][] = [
      ["Replay decoded as an evaluation", "evaluation", R2, "invalid-encoding"],
      ["generation 3, last raw octet deleted", "evaluation", gen3.slice(0, -2), "invalid-encoding"],
      ["generation 3, context null", "evaluation", withItem(5, "f6", evaluationItems(TWO_SPEC).map((x, j) => (j === 1 ? "03" : x))), "unsupported"],
      ["the revision entry repeated", "evaluation", evaluationHex({ ...TWO_SPEC, revisions: [["L", "01"], ["L", "01"]] }), "invalid-evaluation"],
      ["the revision removed, the L request kept", "evaluation", evaluationHex({ ...TWO_SPEC, revisions: [] }), "invalid-evaluation"],
      ["context the typed empty set of empty records", "evaluation", evaluationHex({ ...TWO_SPEC, context: pair(ar("0d", ar("0e", "80")), "80") }), "invalid-evaluation"],
      ["the issuer sequence cleared", "evaluation", evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_REQUEST, authorities: [] }] }), "invalid-evaluation"],
      ["authentications reversed", "evaluation", evaluationHex({ ...TWO_SPEC, authentications: [X, Y] }), "invalid-evaluation"],
      ["an authentication repeated", "evaluation", evaluationHex({ ...TWO_SPEC, authentications: [Y, Y, X] }), "invalid-evaluation"],
      ["a proof Bstr replaced with its inner array", "evaluation", withItem(7, ar(Y, bs(X))), "invalid-evaluation"],
      ["Replay with a 31-octet Basis digest", "replay", ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(TWO.evaluation.digest), bs(TWO.basis.slice(0, 62))), "invalid-replay"],
      ["authentications cleared", "evaluation", evaluationHex({ ...TWO_SPEC, authentications: [] }), "decodes"],
      ["strict false", "evaluation", evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_REQUEST, strict: "f4" }] }), "decodes"],
      ["revision [M, 01] after L, no binding", "evaluation", evaluationHex({ ...TWO_SPEC, revisions: [["L", "01"], ["M", "01"]] }), "decodes"],
      ["§1's Basis digest in §2's Replay", "replay", replayHex(TWO.evaluation.digest, ONE.basis), "decodes"],
    ];
    for (const [what, domain, h, want] of rows) {
      const m = new ReplayWork();
      const d = decodeReplayItem(domain as "evaluation" | "replay", unhex(h), undefined, m);
      assert.equal(d.ok ? "decodes" : d.reason, want, what);
      // No hash before shape passes; one outer hash once it does.
      assert.deepEqual([m.hashes, m.hashedOctets], want === "decodes" ? [1, unhex(h).length] : [0, 0], what);
      if (d.ok) assert.equal(rebuild(d.item), h, what);
    }
    // §1's expected Replay digest for §2: one hash, then address-mismatch. The refusal carries nothing else.
    const m = new ReplayWork();
    const d = decodeReplayItem("replay", unhex(R2), unhex(ONE.replay.digest), m);
    assert.deepEqual(d, { ok: false, reason: "address-mismatch" });
    assert.deepEqual([m.hashes, m.hashedOctets], [1, 98]);
  });

  test("the decoded rows that cannot verify: what the item does and does not show", () => {
    // Cleared authentications: the item keeps the pin G; it never says which body a proof would sign.
    const cleared = decoded("evaluation", evaluationHex({ ...TWO_SPEC, authentications: [] }));
    assert.deepEqual([evaluationAuthentications(cleared), hex(evaluationRequest(cleared, 0).authorities[0]!.observation)], [0, O_REF]);
    // An extra revision is kept with no request naming it; membership runs only one way.
    const extra = decoded("evaluation", evaluationHex({ ...TWO_SPEC, revisions: [["L", "01"], ["M", "01"]] }));
    assert.deepEqual([evaluationRevisions(extra), evaluationRequest(extra, 0).revision], [2, 0]);
    // A Replay with §1's Basis digest keeps §2's evaluation digest: the comparison of two Replay
    // items points to the claimed explanation as the disagreement.
    const r = decoded("replay", replayHex(TWO.evaluation.digest, ONE.basis));
    const r2 = decoded("replay", R2);
    assert.equal(hex(replayEvaluation(r)), hex(replayEvaluation(r2)));
    assert.notEqual(hex(replayBasis(r)), hex(replayBasis(r2)));
  });

  test("every truncation of both §2 items is invalid-encoding with no hash", () => {
    for (const [domain, h] of [["evaluation", E2], ["replay", R2]] as const) {
      const b = unhex(h);
      const m = new ReplayWork();
      for (let n = 0; n < b.length; n += 1) {
        const d = decodeReplayItem(domain, b.subarray(0, n), undefined, m);
        assert.equal(d.ok ? "decodes" : d.reason, "invalid-encoding", `${domain} ${n}`);
      }
      assert.deepEqual([m.items, m.hashes], [b.length, 0]);
      // The empty input with its own digest is still refused before any hash.
      assert.equal(outcome(domain, "", sha("")), "invalid-encoding");
    }
  });
});

describe("§3: which decisions need evidence beyond this reader", () => {
  test("two valid K proofs of C change the evaluation while the Basis stays fixed", () => {
    // The alternate signature comes from the coverage.test.ts fixture altSignK(C, 0x1234567n).
    // Check the fixture independently. The reader only inspects the two proof items.
    const alt = proofOf(K, C_REF, "93c9449be4e3975f799a691f11d3bdab8ac6348ba2afbdfb9310fdb6b32ebdd7" +
      "14741be5b3a1b60c5b676a70cb3baffed12727495c5836b631ff027e5dcaf606");
    const key = createPublicKey({ key: Buffer.from("302a300506032b6570032100" + K, "hex"), format: "der", type: "spki" });
    for (const proof of [alt, X]) assert.ok(verify(null, message(K, C_REF), key, unhex(proof.slice(-128))));
    assert.ok(Y < alt && alt < X);

    const both = "753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c";
    const original = "f4d5477111dfd67858458429bde4f70cb58510b8f27f8cf3b95077d4d4d16564";
    for (const [authentications, octets, evaluation, replay] of [
      [[Y, alt, X], 746, both, original],
      [[Y, alt], 577, "6ef91b0e583f3055b103592bab4a15f26229c79fbdea5a2c5fbe925bf65d2268",
        "9accc06d7aa1725dcfc41aceead59b7affb62262d23d99732f4da29f76b3ac0f"],
      [[Y, X], 577, TWO.evaluation.digest, TWO.replay.digest],
    ] as const) {
      const h = evaluationHex({ ...TWO_SPEC, authentications });
      const r = replayHex(evaluation, TWO.basis);
      assert.deepEqual(measure(h), [octets, evaluation]);
      assert.deepEqual(measure(r), [98, replay]);
      const item = decoded("evaluation", h, evaluation);
      assert.deepEqual(inspectedSpec(item).authentications, authentications);
      const claim = decoded("replay", r, replay);
      assert.deepEqual([hex(replayEvaluation(claim)), hex(replayBasis(claim))], [evaluation, TWO.basis]);
      if (authentications.length === 2) {
        assert.equal(outcome("evaluation", h, both), "address-mismatch");
        assert.equal(outcome("replay", r, original), "address-mismatch");
      }
    }
  });

  test("delivery, carriers and unrelated objects never reach the two items", () => {
    // The members of read.cbor in any order give the same two items; a carrier is not read here.
    const ms = fileMembers(filesFile("read.cbor")).map((m) => m.member).reverse();
    const e = ms.find((m) => m.length === 577)!;
    const r = ms.find((m) => m.length === 98)!;
    assert.deepEqual([hex(e), hex(r)], [E2, R2]);
    // The reader takes exactly one item: a file envelope is refused, not opened.
    assert.equal(outcome("evaluation", filesFile("read.cbor")), "invalid-encoding");
  });

  test("a changed declaration changes the evaluation; a bare flag decodes but establishes nothing", () => {
    // reviewed: (declaration as Bytes, true). Only the declaration changes.
    const reviewed = (declaration: string) => pair(ar("0e", ar(ar(tx("reviewed"), ar("0f", ar("03", "00"))))),
      ar(ar(ar(tx("text/plain"), bs(Buffer.from(declaration, "utf8").toString("hex"))), "f5")));
    const a = evaluationHex({ ...TWO_SPEC, context: reviewed("verified publication authorship") });
    const b = evaluationHex({ ...TWO_SPEC, context: reviewed("checked external grant") });
    const [ea, eb] = [decoded("evaluation", a), decoded("evaluation", b)];
    assert.notEqual(hex(replayItemDigest(ea)), hex(replayItemDigest(eb)));
    assert.notEqual(sha(replayHex(sha(a), TWO.basis)), sha(replayHex(sha(b), TWO.basis)));
    // Both contexts are exposed as checked Values; no meaning is attached to either.
    assert.equal(rebuild(ea), a);
    const bare = evaluationHex({ ...TWO_SPEC, context: pair(ar("0e", ar(ar(tx("reviewed"), "00"))), ar("f5")) });
    assert.equal(outcome("evaluation", bare), "decodes");
    // The empty record is the context of both published runs.
    assert.equal(hex(replayItemBytes(decoded("evaluation", E2))).includes(clean(EMPTY_RECORD)), true);
  });

  test("probe-only and fresh claims: strict false and a new pin are new items with their own digests", () => {
    const probe = evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_REQUEST, strict: "f4" }] });
    const pin = evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_REQUEST, authorities: [[K, J, "00".repeat(32)]] }] });
    for (const h of [probe, pin]) {
      assert.equal(outcome("evaluation", h), "decodes");
      assert.equal(outcome("evaluation", h, TWO.evaluation.digest), "address-mismatch");
    }
    // The body key of the probe is the same question; the item still names no rows.
    assert.equal(inspectedSpec(decoded("evaluation", probe)).requests[0]!.key, BODY_KEY);
  });
});
