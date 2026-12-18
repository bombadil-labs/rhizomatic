// Slice 4.14 (docs/alg2/4-14-endpoints.md), evidence 1: vectors/alg2/basis.md §§25–27. Every
// program, claim, length, digest, count and concatenation below is assembled by the hand encoders
// of ./headers-fixture.ts and compared with the published figures before any calculation; every
// expected field, read, lookup sequence, decision and standing comes from the hand model there or,
// for member 52, from the item's own table and the order rules of the brief.
//
// The opening questions of the brief.
// Why can the archive supply the only proof row for n even when it reports no body for n? Body and
//   proof are separate strict questions, one per component of their own slot; the calculation reads
//   each (index, Ref) on its own and never infers or requires a body behind a proof. Moving M's row
//   at n to entry 5 leaves A's body miss at n in place, and the calculation still passes (§25).
// Which change makes both incoming questions at n disappear? Changing only the signer at 17 from J to
//   K: sourceSigners becomes {K}, n's Header is J's, so the first test (ignore) passes; n → b is no
//   longer admitted, n is never visited and both incoming questions at n (entries 4 and 12) are
//   extra. Its header and proof questions stay: the ignored pair still needs them.
// When one signer has two proofs and one proof has two copies, which rows explain the decision? In
//   §26 read 1 (proof at B) has union rows 00 K, 01 J, 02 K: element K is explained by rows 0 and 2
//   (two proofs), row 0 by both copies (use 3 row 0 and use 4 row 0), element J by row 1 alone.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculateBasis, calculationCorrection, calculationEndpointContributor, calculationEndpointElement, calculationIncomingRow, calculationMember, calculationVertex, calculationEndpointRead, calculationEndpointReads, calculationEndpointRow,
  calculationEndpointUse, calculationEntryUses, calculationIncomingUse, calculationPair, calculationPairField, calculationUse, calculationUseKind,
  calculationUses, CalculationWork, type BasisCalculation,
} from "../src/calculation.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { encodeValue, setSize, type Value } from "../src/value.ts";
import { ar, bs, CBOR, file, HEADER_T, hex, J, K, ma, mb, n as N_REF, N, proofRow, rec, REF_KEY_T, refKey, response, sha, signBy, SEED_J, PROOF_T, tx } from "./hand.ts";
import { calculated, concatenation, fresh } from "./calculation-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { inspectedSpec, pair, withdrawalMember, type BasisSpec, type Entry } from "./basis-fixture.ts";
import { item } from "./inputs-fixture.ts";
import { POLICY, ONE as ONE_BYTES } from "./publication-fixture.ts";
import {
  A, B, C, CHECK, CHECK_PIN, checkClaim, checkModel, checkPorts, fifteen, headerOf, OCTAL, positionsIn, PROOF_RESP_T, resultPairs, SIXTEEN_PUBLISHED,
  sixteenEdits, usedEntries, type Question,
} from "./headers-fixture.ts";

const GRAPH = lazyValue(() => graphOf(CHECK, []));
const ONE_GRAPH = lazyValue(() => graphOf(hex(ONE_BYTES), [hex(POLICY)]));
const enc = (v: Value) => hex(encodeValue(v).bytes);
const digestOf = (h: string) => [h.length / 2, sha(h)] as const;
const STANDALONE = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");

/** Every use's table position and kind, in global use order. */
function trace(c: BasisCalculation): [kind: string, entry: number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry : calculationEndpointUse(c, u).entry;
    return [kind, entry];
  });
}
const kindOf = (q: Question) => (q[1] === "incoming" ? "incoming" : "endpoint");

/** The verdict and where it stopped, by counters. */
function verdictOf(h: string, graph = GRAPH()) {
  const r = checkBasisInputs(fresh(h), graph);
  if (!r.ok) return { stage: "inputs" } as const;
  const meter = new CalculationWork();
  const out = calculateBasis(r.inputs, meter);
  return { stage: out.ok ? "pass" : "fail", meter, calculation: out.ok ? out.calculation : null } as const;
}

describe("Check: program bytes", () => {
  test("Check is 632 octets at its pin and resolves", () => {
    assert.deepEqual(digestOf(CHECK), [632, CHECK_PIN]);
    GRAPH();
  });
});

// ---------------------------------------------------------------------------------------------
// §26

describe("§26 which proofs support one signer", () => {
  const H777 = lazyValue(() => checkClaim({ act: true, digits: "777" }));

  test("true 777 traced: one step, five slot positions, fifteen uses at the published positions, 717 key octets", () => {
    const h = H777();
    assert.deepEqual(digestOf(h), [5515, "ecbb7563d0696f7e837342ffb8db7ac3fd7f304c10780017f826b55b50ac0f35"]);
    const m = checkModel(true, "777");
    const table = fifteen("777");
    const expected = positionsIn(table, m.questions);
    // The published execution order, by hand.
    assert.deepEqual(expected, [9, 1, 7, 13, 4, 0, 6, 12, 3, 10, 2, 8, 14, 5, 11]);
    const meter = new CalculationWork();
    const c = calculated(h, GRAPH(), meter);
    assert.deepEqual(trace(c), m.questions.map((q, i) => [kindOf(q), expected[i]!]));
    // 3 × 59 octets for the incoming keys {role s, target Ref(t)}, 12 × 45 for {ref Ref}.
    assert.deepEqual([meter.corrections, meter.reads, meter.widths, meter.reserved, meter.lookups, meter.keyOctets],
      [1, 0, 5, 15, 15, 3 * 59 + 12 * 45]);
    assert.equal(meter.keyOctets, 717);
    assert.deepEqual([meter.fieldUses, meter.endpointReads, meter.endpointReserved, meter.endpointUses, meter.projections], [8, 6, 12, 12, 6]);
    // Reads within the correction in first field order; the two pairs use reads 0,1,2,3 then 4,5,0,1.
    assert.deepEqual(m.fieldReads, [[0, 1, 2, 3], [4, 5, 0, 1]]);
    assert.equal(calculationEndpointReads(c, 0), 6);
    for (const p of [0, 1]) {
      assert.deepEqual(calculationPair(c, 0, p).reads, m.fieldReads[p]);
      for (let f = 0; f < 4; f += 1) {
        const x = calculationPairField(c, 0, p, f);
        assert.ok(x.selected);
        assert.equal(x.read, m.fieldReads[p]![f]);
        assert.equal(x.value, calculationEndpointRead(c, 0, x.read).value, "the read's own Value, shared");
      }
    }
    assert.deepEqual(m.reads, [["body", B], ["proof", B], ["body", A], ["proof", A], ["body", C], ["proof", C]]);
    m.reads.forEach(([index, ref], r) => {
      const x = calculationEndpointRead(c, 0, r);
      assert.deepEqual([x.index, hex(x.ref), x.width], [index, ref, 2]);
    });
    // Use 9 asks incoming at B even though both fields about B are known; use 14 is the leaf miss.
    assert.deepEqual([calculationUseKind(c, 9), calculationIncomingUse(c, 9).visit, calculationIncomingUse(c, 14).rows], ["incoming", 1, 0]);
    // A later incoming hit after eight endpoint uses, in both directions: C → B's member is row 0 of use 9.
    assert.deepEqual(calculationMember(c, 0, 1, 0).contributors, [{ use: 9, row: 0 }]);
    assert.deepEqual(calculationIncomingRow(c, 9, 0), { correction: 0, pair: 1, member: 0 });
    assert.deepEqual([calculationVertex(c, 0, 0).first, calculationVertex(c, 0, 1).first, calculationVertex(c, 0, 2).first], [0, 9, 14]);
    // Both pairs give true,true with the single member a hit; suppress wins twice; A survives.
    for (const p of [0, 1]) {
      const x = calculationPair(c, 0, p);
      assert.deepEqual([x.tests, x.winner, x.disposition, x.members], [[true, true], 0, "suppress", 1]);
    }
    assert.deepEqual(calculationCorrection(c, 0).ports.map(enc), checkPorts(m).map((p, i) => STANDALONE + [
      ar("0d", ar("0e", ar(ar(tx("ref"), "06")))),
      ar("0d", ar("0e", ar(ar(tx("disputes"), ar("0d", "06")), ar(tx("suppressors"), ar("0d", "06")), ar(tx("target"), "06")))),
      ar("0d", ar("0e", ar(ar(tx("disposition"), "02"), ar(tx("effective"), "00"), ar(tx("source"), "06"), ar(tx("target"), "06")))),
    ][i] + p));
    assert.equal(setSize(calculationCorrection(c, 0).ports[0]!), 1);
  });

  test("read 1: union rows 00, 01, 02; signers K,J,K give the Set J then K; every row link in both directions", () => {
    const c = calculated(H777(), GRAPH());
    const r1 = calculationEndpointRead(c, 0, 1);
    assert.deepEqual([r1.index, hex(r1.ref), r1.rows, r1.contributions, r1.elements, r1.first, r1.misses], ["proof", B, 3, 4, 2, 3, []]);
    // Element 0 (J) from union row 1; element 1 (K) from rows 0 and 2.
    assert.deepEqual([calculationEndpointElement(c, 0, 1, 0), calculationEndpointElement(c, 0, 1, 1)], [[1], [0, 2]]);
    assert.deepEqual([0, 1, 2].map((row) => calculationEndpointRow(c, 0, 1, row)), [
      { element: 1, contributors: [{ use: 3, row: 0 }, { use: 4, row: 0 }] },
      { element: 0, contributors: [{ use: 3, row: 1 }] },
      { element: 1, contributors: [{ use: 4, row: 1 }] },
    ]);
    for (const [use, row, unionRow, element] of [[3, 0, 0, 1], [4, 0, 0, 1], [3, 1, 1, 0], [4, 1, 2, 1]] as const) {
      assert.deepEqual(calculationEndpointContributor(c, use, row), { correction: 0, read: 1, unionRow, element });
    }
    // Both pairs lead to these same positions: read 1 answers B → A's sourceSigners and C → B's targetSigners.
    assert.deepEqual(r1.answers, [{ pair: 0, field: "sourceSigners" }, { pair: 1, field: "targetSigners" }]);
    // Uses 3 and 4 are its components z and aa (p = (z, aa)), at table positions 13 and 4.
    assert.deepEqual([3, 4].map((u) => {
      const x = calculationEndpointUse(c, u);
      return [x.read, x.index, x.member, x.component, x.entry, x.rows];
    }), [[1, "proof", 0, 0, 13, 2], [1, "proof", 1, 1, 4, 2]]);
    // Read 0 (body B): both components return the same Header, one union row with two contributors.
    const r0 = calculationEndpointRead(c, 0, 0);
    assert.deepEqual([r0.rows, r0.elements, calculationEndpointElement(c, 0, 0, 0), calculationEndpointRow(c, 0, 0, 0)],
      [1, 1, [0], { element: 0, contributors: [{ use: 1, row: 0 }, { use: 2, row: 0 }] }]);
    assert.deepEqual(r0.answers, [{ pair: 0, field: "sourceHeader" }, { pair: 1, field: "targetHeader" }]);
    // The reverse use list of every entry: exactly one use each here.
    for (let e = 0; e < 15; e += 1) assert.equal(calculationEntryUses(c, e).length, 1);
  });

  test("the three standalone values by hand: read 1's union, its signer Set and the resolved pair B → A", () => {
    const c = calculated(H777(), GRAPH());
    const rowB = (contents: string, signer: string) => ar(refKey(B), proofRow(contents, B, signer));
    const union = response(REF_KEY_T, PROOF_T, [rowB("00", K), rowB("01", J), rowB("02", K)]);
    assert.deepEqual(digestOf(union), [457, "a04280b02da3f11831be1d3d500b7a62924c01188067cebf027d38bcbaef3e00"]);
    const signerSet = STANDALONE + ar("0d", "07") + ar(bs(J), bs(K));
    assert.deepEqual(digestOf(signerSet), [101, "7dc3dd99731783aa813f9650c7a7478163c98089859b053b14136c5012ba5b37"]);
    const PAIR_T = rec(["source", "06"], ["sourceHeader", ar("0b", HEADER_T)], ["sourceSigners", ar("0d", "07")], ["target", "06"],
      ["targetHeader", ar("0b", HEADER_T)], ["targetSigners", ar("0d", "07")]);
    const resolved = STANDALONE + PAIR_T + ar(bs(B), ar(headerOf(B)), ar(bs(J), bs(K)), bs(A), ar(headerOf(A)), ar(bs(J), bs(K)));
    assert.deepEqual(digestOf(resolved), [645, "3f31678783a6f0d23d6396538ae453b4ad78141247ce3d163b2f55371a20b6f8"]);
    // Now the witness, compared with the hand bytes.
    assert.equal(enc(calculationEndpointRead(c, 0, 1).union), union);
    assert.equal(enc(calculationEndpointRead(c, 0, 1).value), signerSet);
    assert.equal(enc(calculationPair(c, 0, 0).pair), resolved);
    void PROOF_RESP_T;
  });

  test("dropping one entry at a time keeps the input check and fails at the first absent use", () => {
    const table = fifteen("777");
    const order = positionsIn(table, checkModel(true, "777").questions);
    const cases: [number, number, number, string][] = [
      [13, 3, 5119, "843edb9c74880697ad046abab921e93612edce52310656f76d2d1d708d0185f0"],
      [4, 4, 5118, "d8d5eca73de333f15c543a8b5999b4785da4195fbc9dd861fbb67b9bcac5deb1"],
      [0, 5, 5200, "68736a5aa4137a39314038317212bf77d8667b2e706812a56f9bb98b7658e6bb"],
      [6, 6, 5322, "5d6ca6757dddfe35e34afe1428ef0db40708050c577b1e00a294c536a686d42a"],
      [11, 14, 5320, "a6ba2f085360a81b4e72b57dd81185fc5c44e20c2cad8dc2cdc4ab8d7a1f70df"],
    ];
    for (const [drop, use, octets, digest] of cases) {
      assert.equal(order.indexOf(drop), use, "the hand order puts the dropped entry at that use");
      const h = checkClaim({ act: true, digits: "777", entries: table.filter((_, i) => i !== drop) });
      assert.deepEqual(digestOf(h), [octets, digest], `drop ${drop}`);
      const v = verdictOf(h);
      assert.equal(v.stage, "fail", `drop ${drop}`);
      assert.deepEqual([v.meter!.lookups, v.meter!.misses, v.meter!.fields, v.meter!.visits], [use + 1, 1, 0, 0], `drop ${drop}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §27

describe("§27 which tables ask too much", () => {
  test("all 1,024 claims: the input check passes; stops, successes, patterns and counts; every lookup sequence against the model", () => {
    const all: string[] = [];
    const passing: string[] = [];
    const stops: Record<string, number> = {};
    const patterns: Record<string, number> = {};
    let survives = 0;
    let misses = 0;
    let rows = 0;
    for (const act of [false, true]) {
      for (const digits of OCTAL()) {
        const m = checkModel(act, digits);
        const h = checkClaim({ act, digits });
        all.push(h);
        const where = m.visited.length === 3 ? "C" : m.visited.length === 2 ? "B" : "A";
        stops[`${act} ${where}`] = (stops[`${act} ${where}`] ?? 0) + 1;
        const table = fifteen(digits);
        const order = positionsIn(table, m.questions);
        const v = verdictOf(h);
        assert.notEqual(v.stage, "inputs");
        const meter = v.meter!;
        // Every lookup happens: the model's count, each a distinct entry, with no miss.
        assert.deepEqual([meter.lookups, meter.hits, meter.reuses, meter.misses], [order.length, new Set(order).size, order.length - new Set(order).size, 0],
          `${act} ${digits}`);
        assert.deepEqual([meter.fieldUses, meter.endpointReads], [4 * m.pairs.length, m.reads.length], `${act} ${digits}`);
        if (where !== "C") {
          // The first unused entry in table order defeats the claim.
          const first = table.findIndex((_, i) => !order.includes(i));
          assert.deepEqual([v.stage, meter.visits, meter.fields], ["fail", first + 1, 0], `${act} ${digits}`);
          // The exactly-used table passes and runs the same sequence on its own positions.
          const used = usedEntries(digits, m);
          const c = calculated(checkClaim({ act, digits, entries: used }), GRAPH());
          assert.deepEqual(trace(c), m.questions.map((q, i) => [kindOf(q), positionsIn(used, m.questions)[i]!]), `${act} ${digits} trimmed`);
          continue;
        }
        assert.equal(v.stage, "pass", `${act} ${digits}`);
        passing.push(h);
        const c = v.calculation!;
        assert.deepEqual(trace(c), m.questions.map((q, i) => [kindOf(q), order[i]!]), `${act} ${digits}`);
        const k = calculationCorrection(c, 0);
        for (let p = 0; p < k.pairs; p += 1) {
          const x = calculationPair(c, 0, p);
          assert.deepEqual([hex(x.source), hex(x.target), x.tests, x.disposition, x.effective, x.reads],
            [m.pairs[p]!.source, m.pairs[p]!.target, m.pairs[p]!.tests, m.pairs[p]!.disposition, m.pairs[p]!.effective, m.fieldReads[p]]);
        }
        const key = m.pairs.map((p) => p.disposition).join(" then ");
        patterns[key] = (patterns[key] ?? 0) + 1;
        if (setSize(k.ports[0]!) === 1) survives += 1;
        for (let u = 0; u < calculationUses(c); u += 1) {
          const size = calculationUseKind(c, u) === "incoming" ? calculationIncomingUse(c, u).rows : calculationEndpointUse(c, u).rows;
          rows += size;
          if (size === 0) misses += 1;
        }
      }
    }
    assert.deepEqual(stops, { "false A": 384, "false B": 96, "false C": 32, "true A": 288, "true B": 72, "true C": 152 });
    assert.deepEqual(patterns, { "dispute then dispute": 32, "suppress then dispute": 96, "suppress then suppress": 32, "dispute then suppress": 24 });
    assert.deepEqual([passing.length, survives, misses, rows], [184, 88, 1164, 1988]);
    assert.deepEqual([all.length, ...concatenation(all)], [1024, 4306632, "309f1b0aefdd95d52b7023cac947793aad9bfc092794f068b5053c23700c1015"]);
    assert.deepEqual(concatenation(passing), [850772, "aa7daa40937c7819403280e1f26da0d5e0e4b35dd10c2c530a7d9ec292762a3b"]);
  });

  test("the six published claims; both shortened tables traced", () => {
    const published: [boolean, string, Entry[] | undefined, string, number, string][] = [
      [false, "777", undefined, "pass", 5547, "6f9de48a2af05280521bc6de9f43704a47990c556ab923a365745218f3889ef8"],
      [true, "777", undefined, "pass", 5515, "ecbb7563d0696f7e837342ffb8db7ac3fd7f304c10780017f826b55b50ac0f35"],
      [true, "070", undefined, "pass", 4271, "976bbeff490ec723135100f698a7deb05e6b4d937c394696a1d9db4f03bd04c8"],
      [true, "007", undefined, "fail", 3963, "3fb408e8a23995eef5c90cc154217ca2a073c5af058cb73fdaaeb6d2f30f2b94"],
      [true, "007", usedEntries("007", checkModel(true, "007")), "pass", 2155, "2142e839a22145f3b4855d0d8b283dd6a0d381adea5f3316fc4245d2c0594851"],
      [true, "700", usedEntries("700", checkModel(true, "700")), "pass", 3917, "4df0bb06ee915a0d0f97d98456f218d8fc3639a7889a7b79a65a0246ddb5ef2e"],
    ];
    for (const [act, digits, entries, stage, octets, digest] of published) {
      const h = checkClaim({ act, digits, ...(entries === undefined ? {} : { entries }) });
      assert.deepEqual(digestOf(h), [octets, digest], `${act} ${digits}`);
      assert.equal(verdictOf(h).stage, stage, `${act} ${digits}`);
    }
    // True 007 with the nine used entries: the ignored B → A still needs all eight component uses across four reads.
    const m7 = checkModel(true, "007");
    assert.equal(usedEntries("007", m7).length, 9);
    const c7 = calculated(checkClaim({ act: true, digits: "007", entries: usedEntries("007", m7) }), GRAPH());
    assert.deepEqual([calculationCorrection(c7, 0).uses, calculationEndpointReads(c7, 0), calculationPair(c7, 0, 0).disposition], [9, 4, "ignore"]);
    assert.deepEqual(trace(c7).map(([k]) => k), ["incoming", ...Array(8).fill("endpoint")]);
    // True 700 with fourteen: B disputes A, C → B is ignored on C's body and proof misses; no incoming question at C.
    const m70 = checkModel(true, "700");
    const used = usedEntries("700", m70);
    assert.equal(used.length, 14);
    const c70 = calculated(checkClaim({ act: true, digits: "700", entries: used }), GRAPH());
    assert.deepEqual([0, 1].map((p) => calculationPair(c70, 0, p).disposition), ["dispute", "ignore"]);
    const rc = calculationEndpointRead(c70, 0, 4);
    const pc = calculationEndpointRead(c70, 0, 5);
    assert.deepEqual([hex(rc.ref), rc.index, enc(rc.value), rc.misses.length, hex(pc.ref), pc.index, setSize(pc.value), pc.misses.length],
      [C, "body", STANDALONE + ar("0b", HEADER_T) + "80", 2, C, "proof", 0, 2]);
    assert.deepEqual([calculationCorrection(c70, 0).visits, trace(c70).filter(([k]) => k === "incoming").length], [2, 2]);
    // A miss has no element.
    assert.equal(rc.elements, 0);
    assert.throws(() => calculationEndpointElement(c70, 0, 4, 0), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// §25

const SPEC = lazyValue(() => inspectedSpec(fresh(hex(withdrawalMember(52)))));
/** The table position of (name, index, Ref) in member 52, by its key's trailing Ref. */
const at52 = (name: string, index: string, ref: string) => {
  const p = SPEC().requests.findIndex((e) => e.name === name && e.index === index && e.key.endsWith(ref));
  assert.ok(p >= 0, `${name} ${index} ${ref}`);
  return p;
};
/** M's proof row at n, signed by J (entry 17), rebuilt by hand. */
const N_PROOF = lazyValue(() => signBy(SEED_J, N));
const proofResp = (rows: readonly string[]) => pair(PROOF_RESP_T, ar(...rows));
const nRow = (contents: string, signer: string) => ar(refKey(N_REF), proofRow(contents, N_REF, signer));

function edits25() {
  const spec = SPEC();
  const rq = spec.requests;
  assert.deepEqual([rq[17]!.name, rq[17]!.index, rq[5]!.name, rq[5]!.index], ["M", "proof", "A", "proof"]);
  const row17 = nRow(N_PROOF(), J);
  assert.equal(rq[17]!.response, proofResp([row17]), "entry 17 by hand");
  assert.equal(rq[5]!.response, proofResp([]), "entry 5 by hand");
  const set = (changes: Record<number, string>, drop: readonly number[] = [], over: Partial<BasisSpec> = {}) => item({
    ...spec, ...over,
    requests: rq.map((q, k) => (k in changes ? { ...q, response: changes[k]! } : q)).filter((_, k) => !drop.includes(k)),
  });
  const [startOutputs, startCandidates] = resultPairs(hex(file("start.cbor")));
  const signerK = proofResp([nRow(N_PROOF(), K)]);
  return {
    original: item(spec),
    drop5: set({}, [5]),
    drop17: set({}, [17]),
    ff17: set({ 17: proofResp([nRow("ff", J)]) }),
    move: set({ 5: proofResp([row17]), 17: proofResp([]) }),
    copy: set({ 5: proofResp([row17]) }),
    addK: set({ 5: proofResp([nRow("ff", K)]) }),
    signerK: set({ 17: signerK }),
    signerKDrop: set({ 17: signerK }, [4, 12]),
    signerKStart: set({ 17: signerK }, [4, 12], { outputs: startOutputs, candidates: startCandidates }),
  };
}
const PUBLISHED_25: Record<Exclude<keyof ReturnType<typeof edits25>, "original">, readonly [string, number, string]> = {
  drop5: ["fail", 7334, "25055fd6e236f3a16c07f08a1540128ab3210cfb8b812f4e3e95f683e5c85804"],
  drop17: ["fail", 7042, "dbdb42ac3882e67e3171f4d520abb698daa2e149a677f59788bb1355e708b055"],
  ff17: ["pass", 7313, "741641a4516e3ca04955786b4d2092b70e4a5c630a549fa6d8d961f3ff2c6275"],
  move: ["pass", 7480, "c3d5e23eff0318f4013f8d9d893683169b8ccb5dced46957dcf4ad6da663c8f0"],
  copy: ["pass", 7772, "ae353f225d4fb51dab6e4e9f9c7cb5c5511285ca5adfc197d95346736ce97890"],
  addK: ["pass", 7605, "97a8b497d1aecd0c81da1f79794fdeb1b96bdee358c2855db01a35ff8c7acc20"],
  signerK: ["fail", 7480, "b26ef42bb7ab89c819457a754814f89a0a28721e4ee2fdede885692644bbe290"],
  signerKDrop: ["fail", 7078, "71a88e9993e0cf149b9a268356f9f76a016c839dd8ce43fc74ae2cf0870530a4"],
  signerKStart: ["pass", 7219, "b4da44bfc4eb0718cde85b2226ac7f2861d4e242e208ea0732dccb7caddd8667"],
};

describe("§25 which change makes the archive question disappear", () => {
  test("member 52 traced: after ten ordinary uses, instruction 24 at the published positions; entry 7 serves uses 6 and 16; entry 4 has the last use", () => {
    // By the brief's order: incoming at b in (M, A), then n → b's sourceHeader, sourceSigners and
    // targetHeader, each in (M, A), then incoming at a and at n. The positions come from the table itself.
    const expected: [string, number][] = [
      ["incoming", at52("M", "incoming", mb)], ["incoming", at52("A", "incoming", mb)],
      ["endpoint", at52("M", "body", N_REF)], ["endpoint", at52("A", "body", N_REF)],
      ["endpoint", at52("M", "proof", N_REF)], ["endpoint", at52("A", "proof", N_REF)],
      ["endpoint", at52("M", "body", mb)], ["endpoint", at52("A", "body", mb)],
      ["incoming", at52("M", "incoming", ma)], ["incoming", at52("A", "incoming", ma)],
      ["incoming", at52("M", "incoming", N_REF)], ["incoming", at52("A", "incoming", N_REF)],
    ];
    assert.deepEqual(expected.map(([, p]) => p), [10, 2, 9, 1, 17, 5, 7, 0, 11, 3, 12, 4]);
    const c = calculated(item(SPEC()), ONE_GRAPH());
    const t = trace(c);
    assert.deepEqual([t.length, t.slice(0, 10).every(([k]) => k === "read")], [22, true]);
    assert.deepEqual(t.slice(10), expected);
    assert.deepEqual(calculationEntryUses(c, 7), [6, 16]);
    assert.deepEqual([calculationUseKind(c, 6), calculationUseKind(c, 16)], ["read", "endpoint"]);
    assert.deepEqual(calculationEntryUses(c, 4), [21]);
    const k = calculationCorrection(c, 0);
    assert.deepEqual([k.instruction, k.mask, k.endpointReads, k.first, k.uses, k.pairs], [24, 7, 3, 10, 12, 1]);
    // targetHeader at b is a new read inside this correction, though the ordinary read of b at 18 used entry 7 first.
    assert.deepEqual(calculationPair(c, 0, 0).reads, [0, 1, 2, null]);
    assert.deepEqual(calculationPairField(c, 0, 0, 3), { selected: false, field: "targetSigners" });
    // The vertex b's incoming block is uses 10–11; a's 18–19 after the endpoint reads; n's 20–21.
    assert.deepEqual([0, 1, 2].map((v) => {
      const x = calculationEndpointRead(c, 0, v);
      return [x.first, x.misses];
    }), [[12, [13]], [14, [15]], [16, [17]]]);
  });

  test("the §16 edits at the right stage: proof bit, ff at 20 and context pass; the archive miss and signer J at 20 fail", () => {
    const e = sixteenEdits(SPEC());
    for (const [k, published] of Object.entries(SIXTEEN_PUBLISHED)) assert.deepEqual(digestOf(e[k as keyof typeof e]), published, k);
    const want: Record<string, readonly [string, number, number, number]> = {
      // [stage, lookups, misses, fields]
      flip20: ["pass", 22, 0, 2], ff20: ["pass", 22, 0, 2], context10: ["pass", 22, 0, 2],
      remove4: ["fail", 22, 1, 0],
      // Only K is eligible for O1: with J at 20 every question is answered and used, and the verdicts differ.
      signer20: ["fail", 22, 0, 1],
    };
    for (const [k, [stage, lookups, misses, fields]] of Object.entries(want)) {
      const v = verdictOf(e[k as keyof typeof e], ONE_GRAPH());
      assert.equal(v.stage, stage, k);
      assert.deepEqual([v.meter!.lookups, v.meter!.misses, v.meter!.fields], [lookups, misses, fields], k);
    }
  });

  test("the nine edits of entry 17 by hand, then where each passes or fails: the first missing use, the extra entries, the wrong support", () => {
    const e = edits25();
    for (const [k, [stage, octets, digest]] of Object.entries(PUBLISHED_25)) {
      const h = e[k as keyof typeof PUBLISHED_25];
      assert.deepEqual(digestOf(h), [octets, digest], k);
      const v = verdictOf(h, ONE_GRAPH());
      assert.equal(v.stage, stage, k);
    }
    const counters = (h: string) => {
      const v = verdictOf(h, ONE_GRAPH());
      return [v.meter!.lookups, v.meter!.misses, v.meter!.visits, v.meter!.fields];
    };
    // Entry 5 is A's proof at n, use 15; entry 17 is M's, use 14.
    assert.deepEqual(counters(e.drop5), [16, 1, 0, 0]);
    assert.deepEqual(counters(e.drop17), [15, 1, 0, 0]);
    // Signer K alone: ignore wins, n is never visited, both incoming questions at n are extra. Entry 4 is
    // the first unused entry in table order, found before any result is compared.
    assert.deepEqual(counters(e.signerK), [20, 0, 5, 0]);
    // Without 4 and 12: every entry has a use, the verdicts agree and the support differs.
    assert.deepEqual(counters(e.signerKDrop), [20, 0, 19, 2]);
    // With Start's results the calculation passes.
    assert.deepEqual(counters(e.signerKStart), [20, 0, 19, 2]);
  });

  test("moving, copying and adding proofs: contributors, elements and the Basis alone changing", () => {
    const e = edits25();
    const original = calculated(e.original, ONE_GRAPH());
    const read1 = (c: BasisCalculation) => calculationEndpointRead(c, 0, 1);
    // Original: M's row at use 14, A's empty answer at 15.
    assert.deepEqual([read1(original).first, read1(original).misses, calculationEndpointRow(original, 0, 1, 0).contributors], [14, [15], [{ use: 14, row: 0 }]]);
    // Moved: the contributor is use 15; A's body miss at n remains.
    const moved = calculated(e.move, ONE_GRAPH());
    assert.deepEqual([read1(moved).misses, calculationEndpointRow(moved, 0, 1, 0).contributors], [[14], [{ use: 15, row: 0 }]]);
    assert.deepEqual(calculationEndpointRead(moved, 0, 0).misses, [13]);
    // Copied: one union row with both contributors.
    const copied = calculated(e.copy, ONE_GRAPH());
    assert.deepEqual([read1(copied).rows, calculationEndpointRow(copied, 0, 1, 0).contributors], [1, [{ use: 14, row: 0 }, { use: 15, row: 0 }]]);
    // Added K with ff: two union rows, signers {J, K}, J from M and K from A.
    const added = calculated(e.addK, ONE_GRAPH());
    assert.deepEqual([read1(added).rows, read1(added).elements, setSize(read1(added).value)], [2, 2, 2]);
    // Every passing edit keeps the decision and both results; only the Basis bytes change.
    const portsOf = (c: BasisCalculation) => calculationCorrection(c, 0).ports.map(enc);
    for (const c of [moved, copied, added, calculated(e.ff17, ONE_GRAPH())]) {
      assert.deepEqual(portsOf(c), portsOf(original));
      assert.equal(calculationPair(c, 0, 0).disposition, "suppress");
    }
    assert.notEqual(sha(e.addK), sha(e.original));
    // These bytes establish no valid proof in A: the calculation checks none, and Header and proof are read apart.
    assert.equal(enc(calculationEndpointRead(added, 0, 0).value), enc(calculationEndpointRead(original, 0, 0).value));
  });

  test("signer K with Start's results: both tests pass and ignore wins; n's header and proof questions stay", () => {
    const c = calculated(edits25().signerKStart, ONE_GRAPH());
    const p = calculationPair(c, 0, 0);
    assert.deepEqual([hex(p.source), hex(p.target), p.tests, p.winner, p.disposition], [N_REF, mb, [true, true], 0, "ignore"]);
    assert.deepEqual(calculationCorrection(c, 0).visits, 2);
    assert.deepEqual(trace(c).slice(10).map(([k]) => k), ["incoming", "incoming", ...Array(6).fill("endpoint"), "incoming", "incoming"]);
    assert.equal(enc(calculationEndpointRead(c, 0, 1).value), STANDALONE + ar("0d", "07") + ar(bs(K)));
    void CBOR;
  });
});
