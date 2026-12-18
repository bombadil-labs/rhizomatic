// Slice 4.16 (docs/alg2/4-16-replay-reader.md), evidence 2: vectors/alg2/replay.md §5 on the
// committed withdrawal file. Members 0, 51, 52 and 53 are cut from the file by the test's own
// walker. Spans, concatenations, edits and expected digests are derived by hand from those bytes
// before the witness reads anything; the witness's inspection is then compared with them. Finding a
// proof by observer and Ref is test work: the reader neither searches nor matches.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest, basisRequests, decodeBasis, projectBasis } from "../src/basis.ts";
import { decodeInvocation } from "../src/invocation.ts";
import { resultBytes } from "../src/result.ts";
import {
  decodeReplayItem, evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationRequest, evaluationRequests,
  evaluationRevision, evaluationRevisions, replayBasis, replayEvaluation, ReplayWork, sameReplayItem,
} from "../src/replay.ts";
import { inspectValue } from "../src/value.ts";
import { itemLength } from "./basis-fixture.ts";
import { O1_PROOF, withdrawalEvidence } from "./hand.ts";
import { valuePairHex } from "./invocation-fixture.ts";
import {
  bs, decoded, FIVE, handoffFile, hd, hex, inspectedSpec, J, K, labFile, outcome, rebuild, replayHex, sha, TERMS, unhex, WITHDRAW,
  withdrawalContext, withdrawalMember,
} from "./replay-fixture.ts";

const member = (k: keyof typeof WITHDRAW) => withdrawalMember(WITHDRAW[k].member);

/** The spans of the context, the requests and each authentication in an evaluation, by a test walker. */
function walk(b: Uint8Array) {
  assert.equal(b[0], 0x88);
  let at = 1;
  const next = () => {
    const s = at;
    at += itemLength(b, at);
    return [s, at] as const;
  };
  next(); next(); next(); // domain, generation, profile
  const invocation = next();
  const revisions = next();
  const context = next();
  const requests = next();
  const authentications = next();
  assert.equal(at, b.length);
  // Inside the authentication list: its head, then each Bstr of 58 a7 and 167 octets.
  const proofs: [number, number][] = [];
  let p = authentications[0] + (b[authentications[0]]! === 0x98 ? 2 : 1);
  while (p < authentications[1]) {
    assert.deepEqual([b[p], b[p + 1]], [0x58, 0xa7]);
    proofs.push([p + 2, p + 169]);
    p += 169;
  }
  return { invocation, revisions, context, requests, authentications, proofs };
}
const firstDifference = (a: Uint8Array, b: Uint8Array) => {
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i += 1;
  return i;
};

describe("§5: which proof names the archive observation?", () => {
  test("the four identities: Replay names 51 and 52, the evaluation names 53; each item reads with its own digest", () => {
    for (const k of ["replay", "evaluation", "basis", "invocation"] as const) assert.deepEqual([member(k).length, sha(member(k))], [WITHDRAW[k].octets, WITHDRAW[k].digest]);
    assert.equal(hex(member("replay")), replayHex(WITHDRAW.evaluation.digest, WITHDRAW.basis.digest));
    const w = walk(member("evaluation"));
    assert.equal(hex(member("evaluation").subarray(w.invocation[0] + 2, w.invocation[1])), WITHDRAW.invocation.digest);
    // Now the witness, each item independently.
    const r = decoded("replay", member("replay"), WITHDRAW.replay.digest);
    assert.deepEqual([hex(replayEvaluation(r)), hex(replayBasis(r))], [WITHDRAW.evaluation.digest, WITHDRAW.basis.digest]);
    const e = decoded("evaluation", member("evaluation"), WITHDRAW.evaluation.digest);
    assert.equal(rebuild(e), hex(member("evaluation")));
    assert.equal(decodeBasis(member("basis"), unhex(WITHDRAW.basis.digest)).ok, true);
    assert.equal(decodeInvocation("root", member("invocation"), unhex(WITHDRAW.invocation.digest)).ok, true);
  });

  test("revisions A 01, E 01, M 02, R 01; the context's four Bytes fields; the three published spans", () => {
    const b = member("evaluation");
    const w = walk(b);
    const span = ([s, e]: readonly [number, number]) => b.subarray(s, e);
    // By hand first: the context record of handoff §4 and the three concatenations.
    const context = withdrawalContext(hex(handoffFile("publication-proof.cbor")));
    assert.equal(hex(span(w.context)), context);
    assert.deepEqual([w.context[1] - w.context[0], sha(span(w.context))], [FIVE.context.octets, FIVE.context.digest]);
    assert.deepEqual([w.requests[1] - w.requests[0], sha(span(w.requests))], [FIVE.requests.octets, FIVE.requests.digest]);
    const proofs = Buffer.concat(w.proofs.map((p) => span(p)));
    assert.deepEqual([w.proofs.length, proofs.length, sha(proofs)], [42, FIVE.proofs.octets, FIVE.proofs.digest]);
    // The witness's inspection agrees.
    const e = decoded("evaluation", b);
    assert.deepEqual(Array.from({ length: evaluationRevisions(e) }, (_, i) => evaluationRevision(e, i)),
      [["A", "01"], ["E", "01"], ["M", "02"], ["R", "01"]].map(([name, r]) => ({ name, revision: unhex(r!) })));
    assert.equal(valuePairHex(evaluationContext(e)), context);
    const fields = inspectValue(evaluationContext(e)).value as unknown as [string, { kind: string; media: string; contents: Uint8Array }][];
    assert.deepEqual(fields.map(([n, v]) => [n, v.kind, v.media]), [
      ["publicationProof", "bytes", "application/cbor"], ["roster", "bytes", "application/cbor"],
      ["rosterProof", "bytes", "application/cbor"], ["terms", "bytes", "text/plain"],
    ]);
    assert.deepEqual(fields.map(([, v]) => hex(v.contents)), [
      hex(handoffFile("publication-proof.cbor")), hex(labFile("roster-1.cbor")), hex(labFile("proof-1.cbor")), Buffer.from(TERMS, "ascii").toString("hex"),
    ]);
  });

  test("21 strict requests with member 52's triples, each linked to its revision, each with just [K, J, pin]", () => {
    const e = decoded("evaluation", member("evaluation"));
    const basis = decodeBasis(member("basis"));
    assert.ok(basis.ok);
    assert.deepEqual([evaluationRequests(e), basisRequests(basis.basis)], [21, 21]);
    const position: Record<string, number> = { A: 0, E: 1, M: 2, R: 3 };
    for (let i = 0; i < 21; i += 1) {
      const q = evaluationRequest(e, i);
      const t = basisRequest(basis.basis, i);
      assert.deepEqual([q.name, q.index, valuePairHex(q.key)], [t.name, t.index, valuePairHex(t.key)], `${i}`);
      assert.deepEqual([q.revision, evaluationRevision(e, q.revision).name, q.strict], [position[q.name], q.name, true], `${i}`);
      assert.equal(q.authorities.length, 1);
      assert.deepEqual([hex(q.authorities[0]!.issuer), hex(q.authorities[0]!.observer)], [K, J]);
      // The Basis lists the same issuer as speaking.
      assert.deepEqual(t.issuers.map((x) => [hex(x.key), x.spoke]), [[K, true]]);
    }
    // Groups A, E, M, R of 6, 1, 11 and 3.
    const names = Array.from({ length: 21 }, (_, i) => evaluationRequest(e, i).name);
    assert.deepEqual(["A", "E", "M", "R"].map((n) => names.filter((x) => x === n).length), [6, 1, 11, 3]);
  });

  test("42 authentications: J signs the first 21, K the next 21; the two pins lead to 14 and 13", () => {
    const e = decoded("evaluation", member("evaluation"));
    assert.equal(evaluationAuthentications(e), 42);
    const auth = Array.from({ length: 42 }, (_, i) => evaluationAuthentication(e, i));
    assert.deepEqual(auth.map((a) => hex(a.signer)), [...Array(21).fill(J), ...Array(21).fill(K)]);
    // Each J proof names one of the 21 pins and each K proof one receipt the observations list.
    const ev = withdrawalEvidence();
    const pins = Array.from({ length: 21 }, (_, i) => hex(evaluationRequest(e, i).authorities[0]!.observation));
    assert.deepEqual(auth.slice(0, 21).map((a) => hex(a.ref)).sort(), [...pins].sort());
    assert.deepEqual(auth.slice(21).map((a) => hex(a.ref)).sort(), [...ev.receipts.keys()].sort());
    for (const a of auth) assert.equal(hex(a.proof), hex(ev.proofs.get(hex(a.ref))!));
    // Requests 4 and 12: A's and M's incoming negates at n. The same key, different pins.
    for (const p of FIVE.pins) {
      const q = evaluationRequest(e, p.request);
      assert.equal(hex(q.authorities[0]!.observation), p.observation);
      const found = auth.findIndex((a) => hex(a.signer) === hex(q.authorities[0]!.observer) && hex(a.ref) === p.observation);
      assert.equal(found, p.authentication);
    }
    const [q4, q12] = [evaluationRequest(e, 4), evaluationRequest(e, 12)];
    assert.deepEqual([q4.name, q12.name, q4.index, q12.index, valuePairHex(q4.key)], ["A", "M", "incoming", "incoming", valuePairHex(q12.key)]);
  });

  test("the 42 are not the two proofs in context nor the four indexed proofs in the Basis", () => {
    const e = decoded("evaluation", member("evaluation"));
    const auth = new Set(Array.from({ length: 42 }, (_, i) => hex(evaluationAuthentication(e, i).proof)));
    const context = [hex(handoffFile("publication-proof.cbor")), hex(labFile("proof-1.cbor"))];
    const basis = decodeBasis(member("basis"));
    assert.ok(basis.ok);
    const indexed: string[] = [];
    for (let i = 0; i < 21; i += 1) {
      const t = basisRequest(basis.basis, i);
      if (t.index !== "proof" || t.response.form !== "rows") continue;
      type Field = [string, unknown];
      for (const row of inspectValue(t.response.rows).value as unknown as Field[][]) {
        const value = row.find(([n]) => n === "value")![1] as Field[];
        indexed.push(hex((value.find(([n]) => n === "proof")![1] as { contents: Uint8Array }).contents));
      }
    }
    assert.equal(indexed.length, 4);
    assert.ok(indexed.includes(O1_PROOF));
    for (const p of [...context, ...indexed]) {
      assert.equal(unhex(p).length, 167);
      assert.equal(auth.has(p), false);
    }
  });

  test("four edits of the evaluation: lengths, digests, first differences, and the original pins refuse them", () => {
    const original = member("evaluation");
    const h = hex(original);
    const w = walk(original);
    const proof = (i: number) => hex(original.subarray(w.proofs[i]![0], w.proofs[i]![1]));
    const listHead = (n: number) => hd(4, n);
    const authStart = w.authentications[0] * 2;
    // By hand, before the witness.
    const remove14 = h.slice(0, authStart) + listHead(41) + w.proofs.flatMap((_, i) => (i === 14 ? [] : [bs(proof(i))])).join("");
    const at4 = h.indexOf(FIVE.pins[0].observation);
    assert.ok(at4 > 0 && at4 < authStart && at4 > w.requests[0] * 2);
    const pin12 = h.slice(0, at4) + FIVE.pins[1].observation + h.slice(at4 + 64);
    const publication = hex(handoffFile("publication-proof.cbor"));
    assert.equal(h.split(bs(publication)).length, 2);
    const ff = h.replace(bs(publication), bs("ff"));
    const proofs = w.proofs.map((_, i) => proof(i));
    const at = proofs.findIndex((p) => Buffer.compare(unhex(publication), unhex(p)) < 0);
    const withPublication = [...proofs.slice(0, at < 0 ? 42 : at), publication, ...proofs.slice(at < 0 ? 42 : at)];
    const inserted = h.slice(0, authStart) + listHead(43) + withPublication.map(bs).join("");
    const edits = { remove14, pin12, ff, publication: inserted };
    const m = new ReplayWork();
    const originalItem = decoded("evaluation", original);
    const originalReplay = decoded("replay", member("replay"));
    for (const [k, x] of Object.entries(edits) as [keyof typeof FIVE.edits, string][]) {
      const want = FIVE.edits[k];
      assert.deepEqual([unhex(x).length, sha(x)], [want.octets, want.evaluation], k);
      const replay = replayHex(want.evaluation, WITHDRAW.basis.digest);
      assert.deepEqual([unhex(replay).length, sha(replay)], [98, want.replay], k);
      // Now the witness: each decodes under its own digest and refuses the original's.
      const item = decoded("evaluation", x, want.evaluation);
      assert.equal(rebuild(item), x, k);
      assert.equal(outcome("evaluation", x, WITHDRAW.evaluation.digest), "address-mismatch", k);
      const r = decoded("replay", replay, want.replay);
      assert.equal(outcome("replay", replay, WITHDRAW.replay.digest), "address-mismatch", k);
      // First differences: the comparison examines octets through the first difference inclusive.
      const before = m.equalityOctets;
      assert.equal(sameReplayItem(originalItem, item, m), false);
      const examined = m.equalityOctets - before;
      assert.equal(examined, x.length === h.length ? firstDifference(original, unhex(x)) + 1 : 0, k);
      const rb = m.equalityOctets;
      assert.equal(sameReplayItem(originalReplay, r, m), false);
      assert.equal(m.equalityOctets - rb, firstDifference(member("replay"), unhex(replay)) + 1, k);
      assert.ok(firstDifference(member("replay"), unhex(replay)) >= 32 && firstDifference(member("replay"), unhex(replay)) < 64, k);
    }
    // The publication proof sorts after every J proof and before every K proof (3d … < its signer < d7 …).
    assert.equal(at, 21);
    // The h'ff' context keeps a typed Bytes field; the reader never reads its contents as CBOR.
    const ffItem = decoded("evaluation", ff);
    const fields = inspectValue(evaluationContext(ffItem)).value as unknown as [string, { contents: Uint8Array }][];
    assert.equal(hex(fields[0]![1].contents), "ff");
  });

  test("the Basis changes under the same evaluation: the Replay differs from offset 66; both projections agree", () => {
    const basis = hex(member("basis"));
    assert.equal(basis.split(bs(O1_PROOF)).length, 2);
    const flipped = O1_PROOF.slice(0, -2) + (parseInt(O1_PROOF.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
    const changed = basis.replace(bs(O1_PROOF), bs(flipped));
    assert.deepEqual([unhex(changed).length, sha(changed)], [7480, FIVE.flip.basis]);
    const replay = replayHex(WITHDRAW.evaluation.digest, FIVE.flip.basis);
    assert.deepEqual([unhex(replay).length, sha(replay), firstDifference(member("replay"), unhex(replay))], [98, FIVE.flip.replay, FIVE.flip.offset]);
    // The witness: it decodes; the evaluation field is the same; the two Basis items agree below.
    const r = decoded("replay", replay, FIVE.flip.replay);
    assert.equal(hex(replayEvaluation(r)), WITHDRAW.evaluation.digest);
    const m = new ReplayWork();
    assert.equal(sameReplayItem(decoded("replay", member("replay")), r, m), false);
    assert.equal(m.equalityOctets, FIVE.flip.offset + 1);
    const [a, b] = [decodeBasis(member("basis")), decodeBasis(unhex(changed), unhex(FIVE.flip.basis))];
    assert.ok(a.ok && b.ok);
    for (const level of ["candidates", "answer"] as const) {
      assert.equal(hex(resultBytes(projectBasis(a.basis, level))), hex(resultBytes(projectBasis(b.basis, level))), level);
    }
    // Neither the evaluation nor any check here establishes a new run.
    assert.equal(decodeReplayItem("replay", unhex(replay), unhex(WITHDRAW.replay.digest)).ok, false);
  });
});

describe("§5 and §3 together: what a recipient can identify without resolving anything", () => {
  test("from the Replay digest to the evaluation's pins: digests only, nothing fetched", () => {
    const r = decoded("replay", member("replay"));
    const e = decoded("evaluation", member("evaluation"), hex(replayEvaluation(r)));
    const spec = inspectedSpec(e);
    assert.equal(spec.requests.length, 21);
    // The evaluation names the invocation and every observation pin by digest; none is resolved.
    assert.equal(spec.invocation, WITHDRAW.invocation.digest);
    assert.equal(new Set(spec.requests.map((q) => q.authorities[0]![2])).size, 21);
  });
});
