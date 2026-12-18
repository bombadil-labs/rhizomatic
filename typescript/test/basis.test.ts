// Slice 4.9 (docs/alg2/4-9-basis-reader.md), evidence 1: vectors/alg2/basis.md §§1–5 at the
// standalone boundary. Every expected item, length and digest is assembled by the hand encoder of
// ./basis-fixture.ts and compared with the published hex before the witness reads it. Each
// accepted item is then rebuilt from the witness's inspection by that encoder and compared byte
// for byte, and both projections are compared with hand-built result items.
//
// The opening questions. Which of five empty responses with one digest answers the archive
// question at n? (./basis-handoff.test.ts: only entry 4, by its name, index and key.) How can two
// probes return the same Answer when only one carries a commitment? T and V below: the probe
// relation keeps a disposition, not rows, so o = {()} in both; only V's table entry carries the
// digest. Why do "z" and "aa" sort one way as targets in a key and the other way as request
// names? (./basis-orders.test.ts: a key compares encoded octets, where the Text head carries the
// length; a name compares its UTF-8 scalars.)

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  basisArgument, basisArguments, basisAt, basisBytes, basisComponent, basisDigest, basisField, basisFields, basisLength, basisPin,
  basisPublication, basisPublications, basisRequest, basisRequests, basisRestriction, basisRestrictions, basisSlots, BasisWork,
  decodeBasis, projectBasis, sameBasis,
} from "../src/basis.ts";
import { decodeResult, resultBytes, resultDigest, resultForm } from "../src/result.ts";
import { inspectValue } from "../src/value.ts";
import {
  A_REF, answerOf, ar, B_REF, basisHex, basisItems, BODY_T, bs, candidatesOf, clean, DIRECT_PROGRAM, DIRECT_SPEC, E_DIGEST, E_PAIR, entry,
  F_SPEC, hex, int, J, K, K_PUB, L, NULL, O_EMPTY, O_ONE, outcome, P_PIN, P_PUBLISHED, P_SPEC, pair, PK_PUBLISHED, PK_SPEC, PUBLISHED,
  Q_ARG, R_PIN, rebuild, rec, S_K_SPEC, S_PUBLISHED, S_SPEC, sha, T_PUBLISHED, T_SPEC, tx, U_PIN, unhex, V_PUBLISHED, V_SPEC, decoded,
  type BasisSpec,
} from "./basis-fixture.ts";
import { A_SPEC, header, INCOMING_T, incomingKey, POINTER_T, refKey, tg } from "./hand.ts";

const measure = (h: string) => [unhex(h).length, sha(h)] as const;
/** Decode with and without the expected digest, rebuild from inspection, and check both projections by hand. */
function accept(spec: BasisSpec, want: { octets: number; digest: string }) {
  const h = basisHex(spec);
  assert.deepEqual(measure(h), [want.octets, want.digest]);
  const plain = decoded(h);
  const pinned = decoded(h, want.digest);
  for (const b of [plain, pinned]) {
    assert.equal(hex(basisBytes(b)), h);
    assert.equal(hex(basisDigest(b)), want.digest);
    assert.equal(basisLength(b), want.octets);
    assert.equal(rebuild(b), h);
  }
  const candidates = projectBasis(plain, "candidates");
  const answer = projectBasis(plain, "answer");
  assert.equal(hex(resultBytes(candidates)), candidatesOf(spec));
  assert.equal(hex(resultBytes(answer)), answerOf(spec));
  assert.equal(hex(resultDigest(answer)), sha(answerOf(spec)));
  // The default result reader accepts both projections.
  for (const r of [candidates, answer]) assert.ok(decodeResult(resultBytes(r), resultDigest(r)).ok);
  return plain;
}

describe("§1 recover a rejection: P directly and under K's publication", () => {
  test("both published items, their digests, inspection and one common Candidates and Answer", () => {
    assert.equal(basisHex(P_SPEC), clean(P_PUBLISHED));
    assert.equal(basisHex(PK_SPEC), clean(PK_PUBLISHED));
    const p = accept(P_SPEC, PUBLISHED.p);
    const pk = accept(PK_SPEC, PUBLISHED.pk);
    assert.equal(hex(basisPin(p)), P_PIN);
    assert.equal(basisPublications(p), 0);
    assert.equal(basisPublications(pk), 1);
    assert.deepEqual(basisPublication(pk, 0), { importPath: [], ref: unhex(K_PUB) });
    assert.equal(basisAt(p), null);
    // Both input rows of r are recoverable from parameter 0, the rejected (ok = false) one included.
    assert.equal(basisArguments(p), 1);
    const r = basisArgument(p, 0);
    assert.equal(r.ordinal, 0n);
    assert.deepEqual(inspectValue(r.value).value, [[["ok", { kind: "bool", value: false }]], [["ok", { kind: "bool", value: true }]]]);
    assert.deepEqual([basisSlots(p), basisRestrictions(p), basisRequests(p)], [0, 0, 0]);
    // Only the true row reaches the output: one row in keep, an empty candidate record.
    assert.equal(basisFields(p, "outputs"), 1);
    assert.equal(basisField(p, "outputs", 0).label, "keep");
    assert.deepEqual(inspectValue(basisField(p, "outputs", 0).value).value, [[["ok", { kind: "bool", value: true }]]]);
    assert.equal(basisFields(p, "candidates"), 0);
    // Same Candidates bytes and the published Answer digest from both.
    for (const b of [p, pk]) {
      assert.equal(hex(resultBytes(projectBasis(b, "candidates"))), candidatesOf(P_SPEC));
      assert.equal(hex(resultDigest(projectBasis(b, "answer"))), PUBLISHED.pAnswer);
    }
    assert.equal(sameBasis(p, pk), false);
  });

  test("removing the rejected row keeps the Answer and changes Basis", () => {
    const fewer = { ...P_SPEC, args: [[0, pair(ar("0d", rec(["ok", "00"])), ar(ar("f5")))]] } as const satisfies BasisSpec;
    const b = decoded(basisHex(fewer));
    assert.notEqual(hex(basisDigest(b)), PUBLISHED.p.digest);
    assert.equal(hex(resultDigest(projectBasis(b, "answer"))), PUBLISHED.pAnswer);
    // The bytes cannot say which rule rejected (ok = false): a recipient needs P's program for that.
  });
});

describe("§2 a strict read and a probe: S, T and V", () => {
  test("the published hex of S, T and V and the K-only variant", () => {
    assert.equal(basisHex(S_SPEC), clean(S_PUBLISHED));
    assert.equal(basisHex(T_SPEC), clean(T_PUBLISHED));
    assert.equal(basisHex(V_SPEC), clean(V_PUBLISHED));
    accept(S_SPEC, PUBLISHED.s);
    accept(T_SPEC, PUBLISHED.t);
    accept(V_SPEC, PUBLISHED.v);
    // Accepting only K: 36 octets fewer (one [J,false] issuer), the result fixed.
    const k = accept(S_K_SPEC, PUBLISHED.sK);
    assert.equal(PUBLISHED.s.octets - PUBLISHED.sK.octets, 36);
    assert.equal(hex(resultBytes(projectBasis(k, "candidates"))), candidatesOf(S_SPEC));
  });

  test("Replay §2 carries the body hit H under K and returns the singleton empty record", () => {
    const response = pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, A_SPEC))));
    const hit = accept({
      ...S_K_SPEC, requests: [entry({ issuers: [[K, true]], response })], outputs: O_ONE,
    }, { octets: 462, digest: "062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701" });
    const rows = basisRequest(hit, 0).response;
    assert.ok(rows.form === "rows");
    assert.equal(hex(rows.commitment), "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d");
  });

  test("S's strict miss, T's unavailable probe and V's commitment, distinguished by inspection", () => {
    const s = decoded(basisHex(S_SPEC));
    const t = decoded(basisHex(T_SPEC));
    const v = decoded(basisHex(V_SPEC));
    const qs = basisRequest(s, 0);
    assert.equal(qs.name, "L");
    assert.equal(qs.index, "body");
    assert.deepEqual(inspectValue(qs.key).value, [["ref", { kind: "ref", address: unhex(A_REF) }]]);
    // J silent (false, kept) before K speaking; qualification 2 is unknown.
    assert.deepEqual(qs.issuers, [{ key: unhex(J), spoke: false }, { key: unhex(K), spoke: true }]);
    assert.equal(qs.qualification, 2);
    assert.equal(qs.response.form, "rows");
    assert.ok(qs.response.form === "rows");
    assert.deepEqual(inspectValue(qs.response.rows).value, []);
    assert.equal(hex(qs.response.commitment), E_DIGEST);
    assert.deepEqual(basisRequest(t, 0).response, { form: "unavailable" });
    assert.deepEqual(basisRequest(v, 0).response, { form: "commitment", commitment: unhex(E_DIGEST) });
    // V and S agree on the commitment and qualification; only S carries the rows.
    assert.equal(basisRequest(v, 0).qualification, qs.qualification);
    // The component of s: L, source 53, boundary 50, no cutoffs; no trust coordinate travels.
    assert.deepEqual(basisComponent(s, 0, 0), { name: "L", source: unhex("53"), boundary: unhex("50"), cutoffs: [] });
    // S gives o = ∅; T and V give o = {()} and the same Candidates and Answer.
    assert.equal(hex(resultBytes(projectBasis(s, "candidates"))), candidatesOf({ outputs: O_EMPTY, candidates: S_SPEC.candidates }));
    assert.equal(hex(resultBytes(projectBasis(t, "candidates"))), hex(resultBytes(projectBasis(v, "candidates"))));
    assert.equal(hex(resultBytes(projectBasis(t, "answer"))), answerOf({ outputs: O_ONE }));
    assert.equal(sameBasis(t, v), false);
  });

  test("what these bytes cannot decide", () => {
    // The probe's x.rows row (disposition and qualification) is not in the table, only its
    // response form: the reader cannot tell from T or V alone whether a probe or a read used the
    // entry. Neither probe shows the recipient holds rows: V's commitment in S's place still
    // decodes (§4), and only the calculation check, with R's program, refuses it.
    const sv = decoded(basisHex({ ...S_SPEC, requests: [entry({ response: bs(E_DIGEST) })] }));
    assert.equal(basisRequest(sv, 0).response.form, "commitment");
    // The issuer keys are not resolved against any authority and the silence of J is not checked.
    assert.equal(basisRequest(sv, 0).issuers[0]!.spoke, false);
  });
});

describe("§3 reuse without losing dependencies, as shapes on S", () => {
  test("one entry serves a probe and a read; with the probe alone it carries only the digest", () => {
    // R modified to probe and then read the same input keeps one entry as in S: the shape is S's.
    // Selecting the probe alone gives V's response form. One entry cannot show how many uses it served.
    assert.equal(outcome(basisHex(S_SPEC)), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ response: bs(E_DIGEST) })] })), "decodes");
    // The same triple twice is never two entries, whatever the uses.
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry(), entry()] })), "invalid-basis");
  });

  test("a second root slot at identical coordinates under another name needs its own entry", () => {
    const N: typeof L = ["N", "53", "50", []];
    const two = { ...S_SPEC, slots: [[L], [N]], requests: [entry(), entry({ name: "N" })] } as const satisfies BasisSpec;
    const b = decoded(basisHex(two));
    assert.deepEqual([basisRequest(b, 0).name, basisRequest(b, 1).name], ["L", "N"]);
    assert.equal(rebuild(b), basisHex(two));
    // Equal coordinates and rows under two names do not merge: one name's entry alone is another item.
    assert.notEqual(sha(basisHex(two)), sha(basisHex({ ...two, requests: [entry()] })));
  });

  test("the restricted parent E at Basis: the restriction and both components, no trust and no requests", () => {
    const A: typeof L = ["A", "53", "01", []];
    const B: typeof L = ["B", "52", "02", []];
    const spec: BasisSpec = {
      ...S_SPEC, pin: "8e4cd5030fdff7cc0813b81b70cf38c5e5287af0766d642069bb125f76252003", args: [[0, pair(ar("0d", rec(["ok", "00"])), ar(ar("f4"), ar("f5")))]],
      slots: [[A, B]], restrictions: [[[0], 0, [[1, "C", "03", [[1, -1, false]]]]]], requests: [],
    };
    const b = decoded(basisHex(spec));
    assert.deepEqual(basisRestriction(b, 0), { callPath: [0n], slot: 0n, retained: [{ parent: 1n, name: "C", boundary: unhex("03"), cutoffs: [[1n, -1n, false]] }] });
    assert.equal(rebuild(b), basisHex(spec));
    // A trust coordinate has no place here: a five-field component is refused.
    const trusted = basisItems(spec);
    trusted[7] = ar(ar(ar(tx("A"), bs("53"), bs("01"), "80", ar(bs("54"), bs("07"))), ar(tx("B"), bs("52"), bs("02"), "80")));
    assert.equal(outcome(ar(...trusted)), "invalid-basis");
    // Under a parent that exports r directly with the call unused, the restriction is simply absent.
    assert.equal(outcome(basisHex({ ...spec, restrictions: [] })), "decodes");
  });

  test("sparse demanded parameters; slot order z, aa against table order aa, z", () => {
    // Parameter 1 alone (limit recorded, parameter 0 undemanded): sparse entries are fine.
    assert.equal(outcome(basisHex({ ...S_SPEC, args: [[1, Q_ARG]] })), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, args: [] })), "decodes");
    const z: typeof L = ["z", "53", "50", []];
    const aa: typeof L = ["aa", "53", "50", []];
    const ok = { ...S_SPEC, slots: [[z, aa]], requests: [entry({ name: "aa" }), entry({ name: "z" })] } as const satisfies BasisSpec;
    assert.equal(outcome(basisHex(ok)), "decodes");
    assert.equal(outcome(basisHex({ ...ok, requests: [entry({ name: "z" }), entry({ name: "aa" })] })), "invalid-basis");
    // For one name and index incoming, a target-only key (81 fields) precedes context and target (82)
    // whatever the Target values: try a large target first and a small one second.
    const tKey = pair(INCOMING_T.t, incomingKey({ target: tg.text("zzzz") }));
    const ctKey = pair(INCOMING_T.ct, incomingKey({ context: null, target: tg.bool(false) }));
    const inc = (key: string, keyT: string) => entry({ index: "incoming", key, response: pair(ar("0d", rec(["key", keyT], ["value", POINTER_T])), "80") });
    assert.ok(clean(tKey).startsWith("82820e81") && clean(ctKey).startsWith("82820e82"));
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [inc(tKey, INCOMING_T.t), inc(ctKey, INCOMING_T.ct)] })), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [inc(ctKey, INCOMING_T.ct), inc(tKey, INCOMING_T.t)] })), "invalid-basis");
  });
});

describe("§4 decoding versus establishing the claim", () => {
  const S = basisHex(S_SPEC);
  const T = basisHex(T_SPEC);
  const items = (spec: BasisSpec) => basisItems(spec);
  test("each standalone refusal", () => {
    // Append raw f6 to S.
    assert.equal(outcome(S + "f6"), "invalid-encoding");
    // Generation 3 in T and delete the final raw 80.
    const t3 = items(T_SPEC);
    t3[1] = "03";
    assert.equal(outcome(ar(...t3).slice(0, -2)), "invalid-encoding");
    // Generation 3 and remove the issuers in T, repairing the entry's length.
    t3[9] = ar(ar(tx("L"), tx("body"), T_SPEC.requests[0]!.key, "02", NULL));
    assert.equal(outcome(ar(...t3)), "unsupported");
    // Duplicate parameter ordinal 0 in S.
    assert.equal(outcome(basisHex({ ...S_SPEC, args: [[0, Q_ARG], [0, Q_ARG]] })), "invalid-basis");
    // Duplicate the table entry in T.
    assert.equal(outcome(basisHex({ ...T_SPEC, requests: [T_SPEC.requests[0]!, T_SPEC.requests[0]!] })), "invalid-basis");
    // Reverse the issuers in S, or give both false.
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ issuers: [[K, true], [J, false]] })] })), "invalid-basis");
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ issuers: [[J, false], [K, false]] })] })), "invalid-basis");
    // Replace unknown with integer 3 in T.
    assert.equal(outcome(basisHex({ ...T_SPEC, requests: [entry({ response: NULL, qualification: "03" })] })), "invalid-basis");
    // In S replace the response with the pair for o's empty set of empty records.
    assert.equal(outcome(basisHex({ ...S_SPEC, requests: [entry({ response: pair(ar("0d", rec()), "80") })] })), "invalid-basis");
    // Give V a digest field of 31 octets.
    assert.equal(outcome(basisHex({ ...V_SPEC, requests: [entry({ response: bs(E_DIGEST.slice(0, 62)) })] })), "invalid-basis");
    // Check T with the expected Basis digest of V.
    assert.equal(outcome(T, PUBLISHED.v.digest), "address-mismatch");
  });

  test("the rows that decode: what only a calculation or a run can refuse", () => {
    const decodes: [string, BasisSpec][] = [
      ["remove the table entry from S", { ...S_SPEC, requests: [] }],
      ["substitute V's response field in S", { ...S_SPEC, requests: [entry({ response: bs(E_DIGEST) })] }],
      ["substitute S's response field in V", { ...V_SPEC, requests: [entry({ response: E_PAIR })] }],
      ["change S's o to one empty record", { ...S_SPEC, outputs: O_ONE }],
      ["copy S's entry to a second name M after L, with no slot", { ...S_SPEC, requests: [entry(), entry({ name: "M" })] }],
    ];
    for (const [what, spec] of decodes) {
      const b = decoded(basisHex(spec));
      assert.equal(rebuild(b), basisHex(spec), what);
    }
    // Withholding every receipt proof leaves the same item: nothing here refers to proofs of coverage.
    assert.equal(hex(basisDigest(decoded(S))), PUBLISHED.s.digest);
  });
});

describe("§5 conditions for a calculation, at the standalone boundary", () => {
  test("F: the row does not answer the request, yet it decodes, with its attached key kept", () => {
    const f = accept(F_SPEC, PUBLISHED.f);
    const q = basisRequest(f, 0);
    assert.ok(q.response.form === "rows");
    const rows = inspectValue(q.response.rows).value as unknown as [[string, unknown][]][];
    const key = rows[0]![0]![1] as [string, { address: Uint8Array }][];
    assert.equal(hex(key[0]![1].address), B_REF);
    assert.deepEqual(inspectValue(q.key).value, [["ref", { kind: "ref", address: unhex(A_REF) }]]);
    assert.equal(basisRequests(f), 1);
  });

  test("two unequal Headers at one Ref across components; two calls narrowing to C; two unavailable qualifications", () => {
    const M: typeof L = ["M", "53", "50", []];
    const h1 = pair(ar("0d", rec(["key", rec(["ref", "06"])], ["value", HEADER()])), ar(ar(ar(bs(A_REF)), header1("01"))));
    const h2 = pair(ar("0d", rec(["key", rec(["ref", "06"])], ["value", HEADER()])), ar(ar(ar(bs(A_REF)), header1("02"))));
    assert.equal(outcome(basisHex({ ...S_SPEC, slots: [[L], [M]], requests: [entry({ response: h1 }), entry({ name: "M", response: h2 })] })), "decodes");
    assert.equal(outcome(basisHex({ ...S_SPEC, restrictions: [[[0], 0, [[0, "C", "03", []]]], [[1], 0, [[0, "C", "04", []]]]] })), "decodes");
    const twoKeys = (q0: string, q1: string) => ({
      ...T_SPEC,
      // Two keys in r, in typed (Ref octet) order: B's Ref (66…) before A's (e3…).
      args: [[0, pair(ar("0d", rec(["ref", "06"])), ar(ar(bs(B_REF)), ar(bs(A_REF))))]],
      requests: [entry({ response: NULL, qualification: q0 }), entry({ key: pair(rec(["ref", "06"]), ar(bs(B_REF))), response: NULL, qualification: q1 })],
    }) as const satisfies BasisSpec;
    // In the table too, B's key precedes A's: the complete key pairs first differ at 66 versus e3.
    assert.ok(B_REF < A_REF);
    const ordered = { ...twoKeys("00", "02"), requests: [...twoKeys("00", "02").requests].reverse() };
    assert.equal(outcome(basisHex(ordered)), "decodes");
    assert.equal(outcome(basisHex(twoKeys("00", "02"))), "invalid-basis");
  });

  test("the direct export: 77-octet program, 118-octet Basis, and the 100-octet item without r", () => {
    assert.deepEqual(measure(DIRECT_PROGRAM), [PUBLISHED.directProgram.octets, PUBLISHED.directProgram.pin]);
    const d = accept(DIRECT_SPEC, PUBLISHED.direct);
    assert.equal(basisArgument(d, 0).ordinal, 0n);
    const bare = accept({ ...DIRECT_SPEC, args: [] }, PUBLISHED.directBare);
    assert.equal(basisArguments(bare), 0);
    // Both rows survive in keep. The bare item decodes; only the calculation notices r is missing.
    assert.equal(hex(resultBytes(projectBasis(d, "candidates"))), hex(resultBytes(projectBasis(bare, "candidates"))));
    assert.equal(resultForm(projectBasis(bare, "answer")), "answer");
  });
});

describe("the item records no run", () => {
  test("a refusal gives only its reason; a meter records every step", () => {
    const m = new BasisWork();
    const d = decodeBasis(unhex(basisHex({ ...S_SPEC, args: [[0, Q_ARG], [0, Q_ARG]] })), undefined, m);
    assert.deepEqual(d, { ok: false, reason: "invalid-basis" });
    assert.deepEqual(Object.keys(d).sort(), ["ok", "reason"]);
    assert.equal(m.hashes, 0);
    assert.equal(m.items, 1);
    assert.equal(R_PIN.length, 64);
    assert.equal(U_PIN.length, 64);
    assert.equal(int(0), "00");
  });
});

/** The Header record type by hand (04 §2), for the two-Header case. */
function HEADER(): string {
  return rec(["author", "07"], ["authored", ar("0b", "04")], ["generation", "01"], ["lower", ar("0b", "04")], ["profile", "02"], ["ref", "06"], ["upper", ar("0b", "04")]);
}
/** A Header payload at A's Ref whose author differs by the given last octet. */
function header1(last: string): string {
  return ar(bs(K.slice(0, 62) + last), "80", ar("02", "01"), "80", tx("preview.1"), bs(A_REF), "80");
}
