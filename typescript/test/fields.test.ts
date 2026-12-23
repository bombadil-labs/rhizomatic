// Endpoint field projection from strict body and proof unions: spec/alg2/08-discovery.md §4, vectors/alg2/discovery.md §15.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, calculationPair, checkBasisInputs, decodeBasis } from "../src/replay.ts";
import { resolveProgram } from "../src/program.ts";
import { decodeValue, encodeValue } from "../src/value.ts";
import { freshBudget } from "../src/internal/budget.ts";
import { projectEndpoints } from "../src/internal/value/endpoint.ts";
import { ExecutionLimit } from "../src/limits.ts";
import {
  a, A_SPEC, ar, b, B_SPEC, bs, C, clean, header, HEADER_T, hex, INCOMING_T, incomingKey, J, K, opt, optP, P, P2, pointer, POINTER_T, PROOF_T, proofRow, Q, rec, REF_KEY_T, refKey, response, row, sha, tg, tx,
  unhex,
} from "./hand.ts";
import { basisHex, EMPTY_RECORD, pair, responseT, type Entry } from "./basis-fixture.ts";
import { CAUSES_T, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { checkProgram, BODY_RESP_T, PROOF_RESP_T } from "./headers-fixture.ts";
import { tableOrder } from "./incoming-fixture.ts";
import { headerTy } from "./helpers/rules.ts";
import { HEAD } from "./helpers/standing.ts";
import { key, recordT, refT, T_SET } from "./helpers/types.ts";
import { bytesOf, make } from "./helpers/values.ts";

const SET_K = ar("0d", "07");
const OPT_H = opt(HEADER_T);
const X = "80".repeat(32);
const HB = header(b, B_SPEC);
const HA = header(a, A_SPEC);
const signersP = (...ks: string[]) => ar(...ks.map(bs));
const keysHex = (...refs: string[]) => HEAD + ar("0d", REF_KEY_T) + ar(...refs.map(refKey));
const optionHex = (h: string | null) => HEAD + OPT_H + optP(h);
const signersHex = (...ks: string[]) => HEAD + SET_K + signersP(...ks);
/** A pair record: source, then each selected endpoint field, around target. */
function pairHex(s: string, t: string, e: { sh: string | null; ss: string[]; th: string | null; ts: string[] }): string {
  const types: [string, string][] = [["source", "06"], ["sourceHeader", OPT_H], ["sourceSigners", SET_K], ["target", "06"], ["targetHeader", OPT_H], ["targetSigners", SET_K]];
  const items = [bs(s), optP(e.sh), signersP(...e.ss), bs(t), optP(e.th), signersP(...e.ts)];
  return HEAD + rec(...types) + ar(...items);
}
const PR = (r: string, p: string, s: string) => row(refKey(r), proofRow(p, r, s));
const H_UNION = response(REF_KEY_T, HEADER_T, [row(refKey(b), HB), row(refKey(a), HA)]);
const P_UNION = response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, C, J), PR(a, P, K), PR(a, P2, K)]);
const P_NO_P2 = response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, C, J), PR(a, P, K)]);
const P_NO_C = response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, P, K), PR(a, P2, K)]);

const TABLE: [string, string, number, string][] = [
  ["Keys B, X, A", keysHex(b, X, a), 146, "9a437a5ed680458941e44a5a3f03f792c0cf2ab5df5bae7674dc73b6fe454ceb"],
  ["H union", H_UNION, 375, "8ab1b3e9b2c4c464fada2a0444bdf802a531c6832b968edbdc21b667ad8b54c5"],
  ["P union", P_UNION, 1_250, "115cf21b5fd919f4cbdea83f3d5491dcac55304191f55453c291de5a3b5fcf91"],
  ["Header option at B", optionHex(HB), 194, "f38ccf4cb6a05cff22497483141599f758df84bc8a50152d6b07268ba3a8ac58"],
  ["Header option at X", optionHex(null), 106, "f15e70b8325d80ad8b242f412885b730b00fdb318e89167d7b50d318f8a00a78"],
  ["Header option at A", optionHex(HA), 191, "5695c4e471fc60421a730a2ef596d4ded36c117811e427762fcb41fab1b97ced"],
  ["Signers at B", signersHex(K), 67, "4e180ff565e479ba36d677c85ff6657a07a4493fcf7db324399b318eaf2a3ea7"],
  ["Signers at X", signersHex(), 33, "2bd570ecc15c6368c27e62e31f4cf11faf259a4004136b53fd1a1074cae07888"],
  ["Signers at A", signersHex(J, K), 101, "7dc3dd99731783aa813f9650c7a7478163c98089859b053b14136c5012ba5b37"],
  ["A → B", pairHex(a, b, { sh: HA, ss: [J, K], th: HB, ts: [K] }), 614, "0be64ad760b38416df4345a15d998a561d2ccaeb463ead611740c7022cda1fb0"],
  ["B → X", pairHex(b, X, { sh: HB, ss: [K], th: null, ts: [] }), 461, "c5b1ebeefad59fd14687a7ddf260423250e4d33662e3c1a2a14132c2779cdd9d"],
  ["A → A", pairHex(a, a, { sh: HA, ss: [J, K], th: HA, ts: [J, K] }), 645, "c40bdf6ea61a4db05de58d69bb8c21e83cae0cc0496c4e34e625fe07b10e6573"],
  ["A → B without C", pairHex(a, b, { sh: HA, ss: [K], th: HB, ts: [K] }), 580, "53ddbb732752be5b9613d04fc45ba2aa29145db7dd0365f91654be8d976a09d5"],
  ["P union without P2", P_NO_P2, 958, "44c373913e0ef29d66ac52744e3d88eb0918c3545c1f4f872a96eee10e1a21c0"],
  ["P union without C", P_NO_C, 958, "a8b769faae1f101ce08abb496491accf54307c82fd742a1f8421f8351e0df0d9"],
];
const published = (name: string) => clean(TABLE.find((x) => x[0] === name)![1]);

describe("discovery §15 endpoint projection", () => {
  test("hand-derived union and projected field bytes match published lengths and digests", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    assert.ok(b < X && X < a, "keys B, X, A in Ref order");
    assert.ok(clean(C) < clean(P) && clean(P) < clean(P2) && J < K, "C by J, then P and P2 by K");
  });

  test("projectEndpoints projects H union and P union across B, X and A, including losing P2 or C", () => {
    const h = decodeValue(unhex(H_UNION));
    assert.ok(h.ok);
    const hp = projectEndpoints("body", h.value, [0, 1, 1, 2]);
    assert.deepEqual(hp.values.map(bytesOf), [published("Header option at B"), published("Header option at X"), published("Header option at A")]);
    assert.deepEqual([...hp.elementKeys], [0, 2]);
    assert.deepEqual([...hp.elementRows], [0, 1, 2]);

    const p = decodeValue(unhex(P_UNION));
    assert.ok(p.ok);
    const pp = projectEndpoints("proof", p.value, [0, 1, 1, 4]);
    assert.deepEqual(pp.values.map(bytesOf), [published("Signers at B"), published("Signers at X"), published("Signers at A")]);
    assert.deepEqual([...pp.keyElements], [0, 1, 1, 3]);
    assert.deepEqual([...pp.elementRows], [0, 1, 2, 4]);

    const pNoP2 = decodeValue(unhex(P_NO_P2));
    assert.ok(pNoP2.ok);
    const pp2 = projectEndpoints("proof", pNoP2.value, [0, 1, 1, 3]);
    assert.deepEqual(pp2.values.map(bytesOf), [published("Signers at B"), published("Signers at X"), published("Signers at A")]);
    assert.deepEqual([...pp2.elementRows], [0, 1, 2, 3]);

    const pNoC = decodeValue(unhex(P_NO_C));
    assert.ok(pNoC.ok);
    const ppc = projectEndpoints("proof", pNoC.value, [0, 1, 1, 3]);
    assert.deepEqual(ppc.values.map(bytesOf), [published("Signers at B"), published("Signers at X"), published("Signers at B")]);
    assert.deepEqual([...ppc.elementRows], [0, 1, 3]);
  });

  test("projectEndpoints bounds the key count and checks types, bounds and signer order", () => {
    const empty = decodeValue(unhex(response(REF_KEY_T, PROOF_T, [])));
    assert.ok(empty.ok);
    const bounds = new Array<number>(1_025).fill(0);
    assert.equal(projectEndpoints("proof", empty.value, bounds, freshBudget({ keyColumns: 1_024 })).values.length, 1_024);
    bounds.push(0);
    assert.throws(() => projectEndpoints("proof", empty.value, bounds, freshBudget({ keyColumns: 1_024 })), ExecutionLimit);

    const REF_KEY = recordT(["ref", { kind: "ref" }]);
    const BYTES = (h: string) => ({ kind: "bytes", media: "text/plain", contents: unhex(h) });
    const proofRowsT = T_SET(recordT(["key", REF_KEY], ["value", recordT(["proof", { kind: "bytes" }], ["ref", { kind: "ref" }], ["signer", key])]));
    const prow = (r: string, p: string, s: string) => [["key", [["ref", refT(r)]]], ["value", [["proof", BYTES(p)], ["ref", refT(r)], ["signer", { kind: "key", key: unhex(s) }]]]];
    const down = make(proofRowsT, [prow(a, "00", K), prow(a, "01", J)]);
    assert.throws(() => projectEndpoints("proof", down, [0, 2]), TypeError);
    const up = make(proofRowsT, [prow(a, "00", J), prow(a, "01", J), prow(a, "02", K)]);
    const pr = projectEndpoints("proof", up, [0, 3]);
    assert.equal(bytesOf(pr.values[0]!), clean(signersHex(J, K)));
    assert.deepEqual([...pr.elementRows], [0, 2, 3]);

    const bodyT = T_SET(recordT(["key", REF_KEY], ["value", headerTy]));
    const hdrInput = (r: string) => [["author", { kind: "key", key: unhex(K) }], ["authored", { kind: "none" }],
      ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }],
      ["ref", refT(r)], ["upper", { kind: "none" }]];
    const hrow = (r: string) => [["key", [["ref", refT(r)]]], ["value", hdrInput(r)]];
    const twoBodies = make(bodyT, [hrow(b), hrow(a)]);
    assert.throws(() => projectEndpoints("body", twoBodies, [0, 2]), TypeError);
    assert.throws(() => projectEndpoints("body", twoBodies, [0, 1]), TypeError);
    assert.throws(() => projectEndpoints("body", twoBodies, [1, 0, 2]), TypeError);
    assert.throws(() => projectEndpoints("proof", twoBodies, [0, 1, 2]), TypeError);
    assert.throws(() => projectEndpoints("author", twoBodies, [0, 1, 2]), TypeError);
    assert.equal(bytesOf(projectEndpoints("body", twoBodies, [0, 1, 2]).values[1]!), clean(optionHex(HA)));
  });

  test("the live rule path through decodeBasis and calculateBasis builds all four §15 pair-record bytes", () => {
    // A rule selecting all four endpoint fields whose test always ignores, so A → A does not cycle.
    const allFour = RX.bin("and",
      RX.bin("eq", RX.field(RX.row, "sourceHeader"), RX.field(RX.row, "targetHeader")),
      RX.bin("eq", RX.field(RX.row, "sourceSigners"), RX.field(RX.row, "targetSigners")));
    const prog = checkProgram(ruleOf([[allFour, "ignore"]], "ignore"));
    const progBytes = unhex(prog);
    const pin = sha(prog);
    const resolved = resolveProgram(unhex(pin), () => [progBytes]);
    assert.ok(resolved.ok);
    const graph = resolved.graph;

    const INC_RESP_T = responseT(INCOMING_T.rt, POINTER_T);
    const incEntry = (target: string, source: string): Entry => {
      const k = incomingKey({ role: "r", target: tg.ref(target) });
      return {
        name: "s", index: "incoming", key: pair(INCOMING_T.rt, k), issuers: [[K, true]], qualification: "01",
        response: pair(INC_RESP_T, ar(row(k, pointer(null, 0, source, "r", tg.ref(target))))),
      };
    };
    const bodyEntry = (ref: string, h: string | null): Entry => ({
      name: "s", index: "body", key: pair(REF_KEY_T, refKey(ref)), issuers: [[K, true]], qualification: "01",
      response: pair(BODY_RESP_T, ar(...(h === null ? [] : [row(refKey(ref), h)]))),
    });
    const proofEntry = (ref: string, rows: readonly string[]): Entry => ({
      name: "s", index: "proof", key: pair(REF_KEY_T, refKey(ref)), issuers: [[K, true]], qualification: "01",
      response: pair(PROOF_RESP_T, ar(...rows)),
    });

    function livePair(source: string, target: string, proofsOfA: readonly string[]): string {
      const refs = [...new Set([source, target])];
      const entries: Entry[] = [incEntry(target, source)];
      for (const r of refs) {
        entries.push(bodyEntry(r, r === a ? HA : r === b ? HB : null));
        entries.push(proofEntry(r, r === a ? proofsOfA : r === b ? [PR(b, Q, K)] : []));
      }
      const seeds = pair(SEEDS_T, ar(ar(bs(target))));
      const roles = pair(ROLES_T, ar(ar(tx("r"))));
      const survivors = ar(ar(bs(target)));
      const causes = ar(ar("80", "80", bs(target)));
      const decisions = ar(ar(tx("ignore"), "f4", bs(source), bs(target)));
      const outputs = pair(rec(["causes", CAUSES_T], ["decisions", DECISIONS_T], ["survivors", SEEDS_T]), ar(causes, decisions, survivors));
      const spec = basisHex({
        pin, publications: [], at: null, args: [[1, seeds], [3, roles]],
        slots: [[["s", "53", "01", []]], [["s", "53", "01", []]], [["s", "53", "01", []]]],
        restrictions: [], requests: tableOrder(entries), outputs, candidates: EMPTY_RECORD,
      });
      const decoded = decodeBasis(unhex(spec));
      assert.ok(decoded.ok, `decodeBasis: ${decoded.ok ? "" : decoded.reason}`);
      const inputs = checkBasisInputs(decoded.basis, graph);
      assert.ok(inputs.ok, "checkBasisInputs");
      const calc = calculateBasis(inputs.inputs);
      assert.ok(calc.ok, "calculateBasis");
      return hex(encodeValue(calculationPair(calc.calculation, 0, 0).pair).bytes);
    }

    const A_PROOFS = [PR(a, C, J), PR(a, P, K), PR(a, P2, K)];
    const A_NO_C = [PR(a, P, K), PR(a, P2, K)];
    assert.equal(livePair(a, b, A_PROOFS), published("A → B"));
    assert.equal(livePair(b, X, A_PROOFS), published("B → X"));
    assert.equal(livePair(a, a, A_PROOFS), published("A → A"));
    assert.equal(livePair(a, b, A_NO_C), published("A → B without C"));

    // No-fields path (mask 0): pair record keeps source = a before target = b.
    const noFieldsProg = unhex(checkProgram(ruleOf([], "ignore")));
    const noFieldsPin = sha(noFieldsProg);
    const noFieldsResolved = resolveProgram(unhex(noFieldsPin), () => [noFieldsProg]);
    assert.ok(noFieldsResolved.ok);
    const nfSpec = basisHex({
      pin: noFieldsPin, publications: [], at: null,
      args: [[1, pair(SEEDS_T, ar(ar(bs(b))))], [3, pair(ROLES_T, ar(ar(tx("r"))))]],
      slots: [[["s", "53", "01", []]], [["s", "53", "01", []]], [["s", "53", "01", []]]],
      restrictions: [], requests: tableOrder([incEntry(b, a)]),
      outputs: pair(rec(["causes", CAUSES_T], ["decisions", DECISIONS_T], ["survivors", SEEDS_T]),
        ar(ar(ar("80", "80", bs(b))), ar(ar(tx("ignore"), "f4", bs(a), bs(b))), ar(ar(bs(b))))),
      candidates: EMPTY_RECORD,
    });
    const nfDec = decodeBasis(unhex(nfSpec));
    assert.ok(nfDec.ok);
    const nfIn = checkBasisInputs(nfDec.basis, noFieldsResolved.graph);
    assert.ok(nfIn.ok);
    const nfCalc = calculateBasis(nfIn.inputs);
    assert.ok(nfCalc.ok);
    const PAIR0_T = rec(["source", "06"], ["target", "06"]);
    assert.equal(hex(encodeValue(calculationPair(nfCalc.calculation, 0, 0).pair).bytes), clean(HEAD + PAIR0_T + ar(bs(a), bs(b))));
  });
});
