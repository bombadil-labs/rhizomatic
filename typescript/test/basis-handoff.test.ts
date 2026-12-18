// Slice 4.9 (docs/alg2/4-9-basis-reader.md), evidence 2: vectors/alg2/basis.md §6 on member 52 of
// the committed withdrawal file. The member is cut from the file by the test's own walker, its pin
// checked against handoff §4, and read by the witness. Every count, concatenation and digest below
// is computed by hand from the inspected fields with the encoder of ./basis-fixture.ts and compared
// with the published values; each altered item is built by that encoder, never by the witness.
//
// Which of five empty responses with one digest answers the archive question at n? Entries 2, 3,
// 4, 11 and 12 all commit to the same empty set. Only entry 4 is A's incoming negates at n: the
// name, index and key say which question each answers; the digest says only that it was empty.
//
// Why can 4.4 not detect the three edits? The loss report compares two results. All four items
// project to byte-identical Candidates, and the report makes no commitment to a request table.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisDigest, basisRequest, basisRequests, BasisWork, decodeBasis, projectBasis, sameBasis, type BasisItem } from "../src/basis.ts";
import { resultBytes, resultDigest } from "../src/result.ts";
import { inspectValue } from "../src/value.ts";
import {
  basisHex, bs, decoded, entryHex, file, hex, inspectedSpec, K, MEMBER_52, outcome, rebuild, responseHex, sha, SIX, standalone, unhex,
  withdrawalMember, type BasisSpec,
} from "./basis-fixture.ts";
import { J, ma, mb, n as N_REF, O1_PROOF, o1 } from "./hand.ts";
import { report, table, verify, type Intent } from "./verify-fixture.ts";

const MEMBER = () => withdrawalMember(52);
const measure = (h: string) => [unhex(h).length, sha(h)] as const;

describe("§6 member 52: what the table holds", () => {
  test("the pin, the arguments, the slots and the grouping of 21 entries", () => {
    const m = MEMBER();
    assert.deepEqual([m.length, sha(m)], [MEMBER_52.octets, MEMBER_52.digest]);
    const b = decoded(m, MEMBER_52.digest);
    assert.equal(rebuild(b), hex(m));
    const spec = inspectedSpec(b);
    assert.deepEqual(spec.args.map(([o]) => o), [0n, 1n, 2n]);
    assert.deepEqual(spec.slots.map((cs) => cs.map(([name]) => name)), [["R"], ["E"], ["M"], ["M", "A"]]);
    const names = spec.requests.map((q) => q.name);
    assert.equal(names.length, 21);
    const group = (x: string) => names.filter((y) => y === x).length;
    assert.deepEqual([group("A"), group("E"), group("M"), group("R")], [6, 1, 11, 3]);
    assert.deepEqual(names, [...names].sort());
    for (let i = 0; i < 21; i += 1) {
      const q = basisRequest(b, i);
      assert.equal(q.issuers.length, 1);
      assert.deepEqual(q.issuers[0], { key: unhex(K), spoke: true });
      assert.equal(q.qualification, 1);
      assert.equal(q.response.form, "rows");
    }
    // 16 rows in all, four of them proofs; entries 0–5, 11 and 12 are empty.
    const rows = Array.from({ length: 21 }, (_, i) => {
      const r = basisRequest(b, i).response;
      return r.form === "rows" ? (inspectValue(r.rows).value as unknown[]).length : -1;
    });
    assert.equal(rows.reduce((x, y) => x + y, 0), 16);
    assert.deepEqual(rows.flatMap((c, i) => (c === 0 ? [i] : [])), [0, 1, 2, 3, 4, 5, 11, 12]);
    const proofRows = rows.reduce((x, c, i) => x + (basisRequest(b, i).index === "proof" ? c : 0), 0);
    assert.equal(proofRows, 4);
  });

  test("five equal commitments, one archive question at n; entries 0 and 1 share V's digest", () => {
    const b = decoded(MEMBER());
    const commitment = (i: number) => {
      const r = basisRequest(b, i).response;
      assert.ok(r.form === "rows");
      return hex(r.commitment);
    };
    const shared = Array.from({ length: 21 }, (_, i) => i).filter((i) => commitment(i) === SIX.shared);
    assert.deepEqual(shared, [2, 3, 4, 11, 12]);
    assert.equal(commitment(0), "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948");
    assert.equal(commitment(1), commitment(0));
    // A's incoming negates at a, b and n in key order: b (b6…), a (d3…), n (ed…).
    const target = (i: number) => {
      const q = basisRequest(b, i);
      const k = inspectValue(q.key).value as unknown as [string, { kind: string; value?: string; address?: Uint8Array }][];
      return [q.name, q.index, k.map(([f, v]) => [f, v.kind === "text" ? v.value : hex(v.address ?? new Uint8Array())])];
    };
    assert.deepEqual(target(2), ["A", "incoming", [["role", "negates"], ["target", hex(unhex(mb))]]]);
    assert.deepEqual(target(3), ["A", "incoming", [["role", "negates"], ["target", hex(unhex(ma))]]]);
    assert.deepEqual(target(4), ["A", "incoming", [["role", "negates"], ["target", N_REF]]]);
    assert.ok(target(11)[0] === "M" && target(12)[0] === "M");
  });

  test("the three concatenations of §6, derived by hand from the inspected entries", () => {
    const b = decoded(MEMBER());
    const spec = inspectedSpec(b);
    const entries = spec.requests.map(entryHex).join("");
    assert.deepEqual(measure(entries), [SIX.entries.octets, SIX.entries.digest]);
    // The raw member contains exactly these entry arrays, back to back.
    assert.ok(hex(MEMBER()).includes(entries));
    const values = spec.requests.map((q) => standalone(q.response));
    assert.deepEqual(measure(values.join("")), [SIX.values.octets, SIX.values.digest]);
    const digests = values.map((v) => sha(v));
    assert.deepEqual(measure(digests.join("")), [SIX.digests.octets, SIX.digests.digest]);
    // The witness derived the same commitments, each once, from the same bytes.
    const m = new BasisWork();
    const again = decoded(MEMBER());
    assert.ok(decodeBasis(MEMBER(), undefined, m).ok);
    assert.deepEqual([m.hashes, m.commitments, m.commitmentOctets, m.hashedOctets], [22, 21, SIX.values.octets, MEMBER_52.octets + SIX.values.octets]);
    for (let i = 0; i < 21; i += 1) {
      const r = basisRequest(again, i).response;
      assert.ok(r.form === "rows");
      assert.equal(hex(r.commitment), digests[i]);
    }
  });

  test("each indexed proof against its fixture", () => {
    const b = decoded(MEMBER());
    const fixtures: Record<string, string> = {
      [ma]: hex(file("a-proof.cbor")), [mb]: hex(file("b-proof.cbor")), [N_REF]: hex(file("n-proof.cbor")), [o1]: O1_PROOF,
    };
    const seen: string[] = [];
    for (let i = 0; i < 21; i += 1) {
      const q = basisRequest(b, i);
      if (q.index !== "proof") continue;
      const r = q.response;
      assert.ok(r.form === "rows");
      const rows = inspectValue(r.rows).value as unknown as [string, unknown][][];
      if (rows.length === 0) continue;
      assert.equal(rows.length, 1);
      // {key: {ref}, value: {proof Bytes, ref, signer}} in field order.
      type Row = [[string, [[string, { address: Uint8Array }]]], [string, [[string, { media: string; contents: Uint8Array }], [string, { address: Uint8Array }], [string, { key: Uint8Array }]]]];
      const [key, value] = rows[0]! as unknown as Row;
      const ref = hex(key[1][0][1].address);
      const [proof, rowRef, signer] = value[1];
      assert.equal(proof[1].media, "application/cbor");
      assert.equal(hex(proof[1].contents), fixtures[ref]);
      assert.equal(hex(rowRef[1].address), ref);
      // The signer is the key inside the proof item, after its 35-octet head.
      assert.equal(hex(signer[1].key), fixtures[ref]!.slice(70, 134));
      seen.push(`${q.name}:${ref === o1 ? "o1" : ref === ma ? "a" : ref === mb ? "b" : "n"}`);
    }
    assert.deepEqual(seen.sort(), ["M:a", "M:b", "M:n", "R:o1"]);
    assert.equal(fixtures[ma]!.slice(70, 134), J);
  });
});

/** The original and three §6 edits, each built by hand from the inspected spec. */
function edits(): Record<"original" | "remove4" | "digest4" | "flip20" | "ff20", string> {
  const spec = inspectedSpec(decoded(MEMBER()));
  const requests = spec.requests;
  const original = basisHex(spec);
  // Entry 20 is R's proof of O1: replace the 167-octet Bytes contents in its response.
  const r20 = requests[20]!.response;
  assert.equal(requests[20]!.name, "R");
  assert.ok(r20.includes(bs(O1_PROOF)));
  const flipped = O1_PROOF.slice(0, -2) + (parseInt(O1_PROOF.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
  const with20 = (contents: string): BasisSpec => ({ ...spec, requests: requests.map((q, i) => (i === 20 ? { ...q, response: r20.replace(bs(O1_PROOF), bs(contents)) } : q)) });
  return {
    original,
    remove4: basisHex({ ...spec, requests: requests.filter((_, i) => i !== 4) }),
    digest4: basisHex({ ...spec, requests: requests.map((q, i) => (i === 4 ? { ...q, response: bs(SIX.shared) } : q)) }),
    flip20: basisHex(with20(flipped)),
    ff20: basisHex(with20("ff")),
  };
}

describe("§6 three changes, the opaque proof, equality and the loss report", () => {
  test("each change decodes with its own digest and projects to the same Candidates and Answer", () => {
    const e = edits();
    assert.equal(e.original, hex(MEMBER()));
    for (const k of ["remove4", "digest4", "flip20", "ff20"] as const) {
      assert.deepEqual(measure(e[k]), [SIX[k].octets, SIX[k].digest], k);
      const b = decoded(e[k], SIX[k].digest);
      assert.equal(rebuild(b), e[k]);
      assert.equal(hex(resultDigest(projectBasis(b, "candidates"))), SIX.candidates, k);
      assert.equal(hex(resultDigest(projectBasis(b, "answer"))), SIX.answer, k);
      assert.equal(outcome(e[k], MEMBER_52.digest), "address-mismatch", k);
    }
    // The flipped and the one-octet proof stay typed Bytes: their contents are never read as CBOR.
    const ff = decoded(e.ff20);
    const r = basisRequest(ff, 20).response;
    assert.ok(r.form === "rows");
    assert.equal(responseHex(ff, 20).includes(bs("ff")), true);
    assert.equal(basisRequests(decoded(e.remove4)), 20);
    assert.deepEqual(basisRequest(decoded(e.digest4), 4).response, { form: "commitment", commitment: unhex(SIX.shared) });
  });

  test("comparing claims: equal copies, a length difference, a late difference and the last octet", () => {
    const e = edits();
    const original = decoded(e.original);
    const m = new BasisWork();
    assert.equal(sameBasis(original, decoded(hex(MEMBER())), m), true);
    assert.deepEqual([m.equalities, m.equalityOctets], [1, MEMBER_52.octets]);
    assert.equal(sameBasis(original, decoded(e.remove4), m), false);
    assert.deepEqual([m.equalities, m.equalityOctets], [2, MEMBER_52.octets]);
    // The flip: equal lengths, first difference at the proof's last octet, examined inclusive.
    const at = unhex(e.original).findIndex((x, i) => x !== unhex(e.flip20)[i]);
    assert.equal(sameBasis(original, decoded(e.flip20), m), false);
    assert.deepEqual([m.equalities, m.equalityOctets], [3, MEMBER_52.octets + at + 1]);
    // Same digests are never consulted: a forged equal digest field would not matter, and the
    // digests of original and flip differ anyway. The last octet of the item: the final octet of a's Ref.
    const last = hex(MEMBER()).slice(0, -2) + (MEMBER()[MEMBER_52.octets - 1]! ^ 1).toString(16).padStart(2, "0");
    const lastItem = decoded(last);
    assert.equal(sameBasis(original, lastItem, m), false);
    assert.deepEqual([m.equalities, m.equalityOctets], [4, 2 * MEMBER_52.octets + at + 1]);
    assert.notEqual(hex(basisDigest(lastItem)), MEMBER_52.digest);
  });

  test("4.4: the loss report verifies with Start against all four items and stays unverified without it", () => {
    const e = edits();
    const pin = sha(file("one.cbor"));
    const start = hex(file("start.cbor"));
    const side = (digest: string): Intent => ({ expected: pin, verdict: "verdicts", support: "support", unit: "mapping Ref", actual: pin, obs: { level: "candidates", digest } });
    const loss = () => report(hex(file("loss.cbor")));
    const items = [e.original, e.remove4, e.digest4, e.flip20].map((h) => hex(resultBytes(projectBasis(decoded(h), "candidates"))));
    // All four projections are the same bytes: the comparison sees nothing of the edits.
    assert.equal(new Set(items).size, 1);
    assert.equal(sha(items[0]!), SIX.candidates);
    for (const item of items) {
      assert.equal(verify(loss(), side(sha(start)), side(SIX.candidates), table([start, item])), "verified");
      assert.equal(verify(loss(), side(sha(start)), side(SIX.candidates), table([item])), "unverified");
    }
  });
});
