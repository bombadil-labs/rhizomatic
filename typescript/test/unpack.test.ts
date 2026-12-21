// Slice 3.58 (docs/alg2/3-58-bytes.md), evidence 2: Unpack of vectors/alg2/replay.md §41. The program
// and all five §41 items are rebuilt by hand (./unpack-fixture.ts) before any witness call: the two
// proofs by the hand signer, the evidence Set and the Answer and Candidates from Prefer's model at
// mask 7 with that Set. The run at 05 with preferred K is retained at Replay, its Basis calculated
// after transport and verified offline on the recipient's own holdings.
//
// Which proof supplied each list? Each evidence row is followed to its marks row, to the component
// request that returned it and to the one that completed empty, naming the response, the
// observation and the receipt; every Number is compared with the detached proof octet in that
// response. Where can the reader check the signer and the assertion? Both ship offers and the block
// are followed through 43 and 42 to the matching proofs, and the author match is checked there.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { calculationContributors, calculationInstruction, calculationRead, calculationUse, type BasisCalculation } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { runInstruction, runShared, type Decision, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { encodeRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest } from "../src/replay.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof, type ReplayRecord } from "../src/retain.ts";
import { sharedEntries, sharedUseCount } from "../src/shared.ts";
import { contributorsAt, inspectStrict, strictDemand, strictValue } from "../src/strict.ts";
import { encodeValuePair, type OperationRun, type Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { answerOf, bindOf, KEYS, REFS } from "./connect-fixture.ts";
import { fresh } from "./computed-fixture.ts";
import { at, F, qOf, SNAPSHOT, withheldKey, offersOf } from "./choose-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { transport, verifyClaim } from "./reproduce-fixture.ts";
import { tableOf } from "./loose-fixture.ts";
import { basisItem, claimOf, evaluationItem } from "./question-fixture.ts";
import { answerItem, candidatesItem, field } from "./result-fixture.ts";
import { ar, claimOfItems, hex, itemsOf, model, offersHex, tx, type Items6, type Pref } from "./prefer-fixture.ts";
import {
  CBOR, EVIDENCE, EVIDENCE_T, evidenceHex, evidenceRowP, numP, PROOF_E, PROOF_S, PUBLISHED, sha, UNPACK, UNPACK_BYTES, UNPACK_FILE, UNPACK_PIN, unpackInputs,
} from "./unpack-fixture.ts";

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const sized = (h: string) => [h.length / 2, sha(h)] as const;
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(UNPACK, []));

/** Both results from the §24 rows at the same preference and the hand evidence, without executing. */
function expected(pref: Pref = "K") {
  const m = model({ requests: ["t"], offers: offersOf("05"), pref });
  const outputs = [field("choice", m.choiceHex), field("evidence", evidenceHex())];
  return {
    answer: answerItem(outputs),
    candidates: candidatesItem(outputs, [field("board", m.boardHex), field("eligible", offersHex(m.offers))]),
  };
}

const cache = new Map<string, ReturnType<typeof retain>>();
function run(pref: Pref = "K", withhold: ReadonlySet<string> = new Set()) {
  const k = `${pref} ${[...withhold].join(",")}`;
  if (!cache.has(k)) cache.set(k, retain(unpackInputs("05", pref, withhold)));
  return cache.get(k)!;
}
function verifyOn(x: Items6, pref: Pref = "K", withhold: ReadonlySet<string> = new Set()) {
  const o = unpackInputs("05", pref, withhold);
  const t = transport([o.lab.C, o.lab.E, o.lab.S], ["C", "E", "S"], x.evaluation);
  return verifyClaim(claimOfItems(x), o, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}
const ok = () => {
  const p = run();
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return { p, r: p.r.outcome.run, x: itemsOf(p), rec: p.r.record! };
};

/** The octets of the byte string item at the start of a hex string, and what follows. */
function bstr(h: string): { octets: string; rest: string } {
  const b = Buffer.from(h, "hex");
  assert.equal(b[0]! >> 5, 2);
  const n = b[0]! & 31;
  const [start, length] = n < 24 ? [1, n] : n === 24 ? [2, b[1]!] : [3, b.readUInt16BE(1)];
  return { octets: b.subarray(start, start + length).toString("hex"), rest: b.subarray(start + length).toString("hex") };
}
/** The proof octets inside one proof row payload [[media, proof], ref, signer]. */
const proofOfRow = (rowPayload: string) => {
  const [bytes, ref, signer] = arrayItems(rowPayload);
  const [media, proof] = arrayItems(bytes!);
  assert.equal(media, tx(CBOR));
  return { proof: bstr(proof!).octets, ref: bstr(ref!).octets, signer: bstr(signer!).octets };
};
/** Every Number of one evidence row's List against the octets of a proof. */
function sameOctets(rowPayload: string, proof: string) {
  const [media, octets, ref, signer] = arrayItems(rowPayload);
  assert.equal(media, tx(CBOR));
  const numbers = arrayItems(octets!);
  const bytes = [...Buffer.from(proof, "hex")];
  assert.equal(numbers.length, bytes.length);
  numbers.forEach((n, i) => assert.equal(n, numP(bytes[i]!), `octet ${i}`));
  return { ref: bstr(ref!).octets, signer: bstr(signer!).octets };
}

describe("§41: Unpack and its items, rebuilt", () => {
  test("Choose through 46, unpacked at 47 and the output evidence: exactly unpack.cbor, 7,259 octets and the published pin", () => {
    assert.deepEqual([UNPACK_BYTES.length, sha(UNPACK_FILE)], UNPACK_PIN);
    assert.equal(UNPACK, UNPACK_FILE);
  });
  test("both proofs and the evidence Set by hand at the published sizes; the fixed positions; K precedes L at 35", () => {
    assert.deepEqual(sized(PROOF_E), PUBLISHED.e);
    assert.deepEqual(sized(PROOF_S), PUBLISHED.s);
    assert.deepEqual(sized(evidenceHex()), PUBLISHED.evidence);
    for (const [proof, signer, ref] of [[PROOF_E, KEYS.K!, REFS.e!], [PROOF_S, KEYS.L!, REFS.s!]] as const) {
      const b = Buffer.from(proof, "hex");
      assert.deepEqual([b[33], b[67], b[101]], [88, 88, 88]);
      assert.deepEqual([b[34], b[68], b[102]], [32, 32, 64]);
      assert.equal(b.subarray(35, 67).toString("hex"), signer);
      assert.equal(b.subarray(69, 101).toString("hex"), ref);
      assert.equal(b.subarray(103, 167).length, 64);
    }
    const [e, s] = [PROOF_E, PROOF_S].map((h) => Buffer.from(h, "hex"));
    assert.equal(Buffer.compare(e!.subarray(0, 35), s!.subarray(0, 35)), 0, "positions 0–34 agree");
    assert.deepEqual([e![35], s![35]], [215, 252]);
  });
  test("Answer and Candidates by hand at the published sizes", () => {
    const x = expected();
    assert.deepEqual(sized(x.answer), PUBLISHED.answer);
    assert.deepEqual(sized(x.candidates), PUBLISHED.candidates);
  });
});

describe("§41: the run at 05 with preferred K", () => {
  test("Answer and Candidates of the Replay run are the hand items; the 33 uses, 33 entries and 66 authentications", () => {
    const { r, x, rec } = ok();
    const want = expected();
    assert.deepEqual([x.answer, x.candidates], [want.answer, want.candidates]);
    const shared = runShared(r);
    assert.deepEqual([sharedUseCount(shared), sharedEntries(shared), evaluationAuthentications(replayRecordEvaluation(rec))], [33, 33, 66]);
    const u = runInstruction(r, 47);
    assert.ok(u.executed && u.operation !== null);
    assert.equal(enc(u.operation.result), ar(EVIDENCE_T, ar(...EVIDENCE.map((e) => evidenceRowP(e)))));
  });

  test("runs at Answer and at Candidates return exactly the projections", () => {
    const want = expected();
    for (const level of ["answer", "candidates"] as const) {
      const o = unpackInputs();
      const r = runCalls(o.selection(), o.args(), ["choice", "evidence"], ["board", "eligible"], level, false, null, tableOf(o.lab, []), bindOf(), [], () => true);
      assert.ok(r.outcome.ok);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), want[level]);
    }
  });

  test("the Basis calculates after transport and the report verifies offline on the recipient's holdings", () => {
    const { x } = ok();
    assert.equal(stage(x.basis, GRAPH()), "pass");
    assert.equal(verifyOn(x).r.ok, true);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence rows to their sources

/** The evaluation request position whose run entry is a given demand's request. */
function requestPosition(rec: ReplayRecord, request: Parameters<typeof encodeRequest>[0]): number {
  const want = hex(encodeRequest(request));
  const n = 33;
  for (let p = 0; p < n; p += 1) if (hex(encodeRequest(replayRecordEntry(rec, p).demand.request)) === want) return p;
  assert.fail("no evaluation request carries this demand");
}

describe("§41: evidence rows to the proofs, on execution", () => {
  test("each evidence row → 47 → its marks row at 41 → the contributing component request; the other component completed empty", () => {
    const { r, rec } = ok();
    const u = runInstruction(r, 47);
    const marks = runInstruction(r, 41);
    assert.ok(u.executed && u.operation !== null && marks.executed && marks.read !== null && marks.read !== undefined);
    const links = u.operation.links();
    assert.ok(links.kind === "project");
    const read = marks.read;
    const demands = inspectStrict(read).demands;
    const ev = replayRecordEvaluation(rec);
    // Keys at 41 are the sources e then s; components E (0) then S (1).
    const expectations = [{ key: 0, holder: 0, row: EVIDENCE[0]!, hand: PROOF_E, author: KEYS.K! }, { key: 1, holder: 1, row: EVIDENCE[1]!, hand: PROOF_S, author: KEYS.L! }];
    for (const [j, want] of expectations.entries()) {
      const rowHex = payloadOf(enc(u.operation.resultRow(j)));
      assert.equal(rowHex, evidenceRowP(want.row));
      const [k]: readonly number[] = links.contributors[j]!;
      assert.equal(links.contributors[j]!.length, 1);
      const marksRow = payloadOf(enc(u.operation.inputRow(k!)));
      assert.equal(marksRow, arrayItems(payloadOf(enc(strictValue(read))))[k!], "47's input is 41's row");
      const contributors = contributorsAt(read, k!);
      assert.equal(contributors.length, 1);
      const [c] = contributors;
      // Both component requests for this key: the holder's returned one row, the other none.
      const both = [0, 1].map((comp) => strictDemand(read, want.key, comp));
      assert.deepEqual(both.map((d) => d.rows), want.holder === 0 ? [1, 0] : [0, 1]);
      assert.equal(c!.demand, both[want.holder]!.demand);
      for (const [comp, link] of both.entries()) {
        const d = demandAt(demands, link.demand);
        assert.ok(d.mode === "strict");
        const resp = inspectResponse(d.response);
        const cov = inspectCoverage(d.coverage);
        assert.equal(sha(Buffer.from(resp.bytes).toString("hex")), hex(cov.digest!), "the response is the covered one");
        assert.equal(resp.rows, comp === want.holder ? 1 : 0);
        // The observation by J of K's receipt, as pinned for this question.
        assert.equal(cov.issuers.length, 1);
        const [iss] = cov.issuers;
        assert.deepEqual([hex(iss!.issuer), hex(iss!.observer)], [KEYS.K, KEYS.J]);
        assert.equal(hex(iss!.observation.ref), sha(hex(iss!.observation.bytes)));
        assert.ok(iss!.receipt !== null);
        assert.equal(hex(iss!.receipt.ref), sha(hex(iss!.receipt.bytes)));
        // The evaluation request and its authentications name the same observation and receipt proofs.
        const p = requestPosition(rec, d.request);
        for (const role of ["observation", "receipt"] as const) {
          const body: { readonly proofs: readonly Uint8Array[] } = role === "observation" ? iss!.observation : iss!.receipt!;
          const a = replayRecordProof(rec, p, 0, role, 0);
          assert.equal(hex(evaluationAuthentication(ev, a).proof), hex(body.proofs[0]!));
        }
        if (comp !== want.holder) continue;
        // The contributing row: the detached proof octets, compared Number by Number.
        assert.equal(c!.row, 0);
        const evidence = rowEvidence(d.response, c!.row);
        assert.ok(evidence.proof !== null);
        // The marks row carries the same proof, Ref and signer.
        const fromRow = proofOfRow(arrayItems(marksRow)[1]!);
        assert.deepEqual([fromRow.proof, fromRow.ref, fromRow.signer], [want.hand, want.row.ref, want.author]);
        const got = sameOctets(rowHex, hex(evidence.proof));
        assert.equal(hex(evidence.proof), want.hand, "the response row's proof is the hand proof");
        assert.deepEqual([got.ref, got.signer], [hex(evidence.ref), want.author]);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Offers to proofs

interface Hops {
  readonly name: string;
  readonly offers: OperationRun;
  readonly paired: OperationRun;
  readonly signed: OperationRun;
  readonly unpacked: OperationRun;
}
function runHops(r: ProgramRun): Hops {
  const op = (k: number) => {
    const x = runInstruction(r, k);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
    return x.operation;
  };
  return { name: "run", offers: op(44), paired: op(43), signed: op(42), unpacked: op(47) };
}
function calculationHops(calc: BasisCalculation): Hops {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  return { name: "calculation", offers: op(44), paired: op(43), signed: op(42), unpacked: op(47) };
}
/** Each offer row in eligible order → paired → signed's body row and its matching proofs → the evidence row of each. */
function offerProofs(h: Hops): { offer: string; evidence: number[] }[] {
  const ol = h.offers.links();
  const sl = h.signed.links();
  const ul = h.unpacked.links();
  assert.ok(ol.kind === "project" && sl.kind === "match" && ul.kind === "project");
  const out: { offer: string; evidence: number[] }[] = [];
  for (let o = 0; o < h.offers.resultSize; o += 1) {
    const [pi] = ol.contributors[o]!;
    const [, sg] = h.paired.pairSources(pi!);
    const bodyRow = sl.kept[sg]!;
    const proofs = h.signed.group(sl.groups[bodyRow]!);
    const header = enc(h.signed.inputRow(bodyRow));
    const evidence: number[] = [];
    for (const g of proofs) {
      // The proof matched on (Ref, author) = (Ref, signer): the author match, checked on the rows.
      const proofRow = enc(h.signed.rightRow(g));
      const j: number = ul.contributors.findIndex((c: readonly number[]) => c.length === 1 && c[0] === g);
      assert.ok(j >= 0, `${h.name}: marks row ${g} feeds an evidence row`);
      const p = proofOfRow(arrayItems(payloadOf(proofRow))[1]!);
      const row = sameOctets(payloadOf(enc(h.unpacked.resultRow(j))), p.proof);
      assert.deepEqual([row.ref, row.signer], [p.ref, p.signer], `${h.name}: evidence ${j} carries the proof's Ref and signer`);
      // The author match: the kept header row {key {ref}, value {author, …}} names this Ref and this key.
      const [key, value] = arrayItems(payloadOf(header));
      assert.deepEqual([bstr(arrayItems(key!)[0]!).octets, bstr(arrayItems(value!)[0]!).octets], [p.ref, p.signer], `${h.name}: author match`);
      evidence.push(j);
    }
    const value = arrayItems(payloadOf(enc(h.offers.resultRow(o))))[3]!;
    out.push({ offer: value, evidence });
  }
  return out;
}

describe("§41: both ship offers and the block reach the matching proofs via 43 and 42", () => {
  test("on execution and on the calculation of the transported Basis: m and p (ship) → e's proof by K, n (block) → s's proof by L", () => {
    const { r, x } = ok();
    const want = [{ offer: tx("ship"), evidence: [0] }, { offer: tx("block"), evidence: [1] }, { offer: tx("ship"), evidence: [0] }];
    const a = offerProofs(runHops(r));
    const b = offerProofs(calculationHops(calculated(x.basis, GRAPH())));
    assert.deepEqual(a, want);
    assert.deepEqual(b, a);
    // The eligible rows are m, n, p by mapping Ref.
    const offers = runHops(r).offers;
    const mappings = Array.from({ length: offers.resultSize }, (_, o) => bstr(arrayItems(payloadOf(enc(offers.resultRow(o))))[1]!).octets);
    assert.deepEqual(mappings, [REFS.m, REFS.n, REFS.p]);
  });

  test("after transport each evidence row leads to both signed answers, including the empty one", () => {
    const { x } = ok();
    const calc = calculated(x.basis, GRAPH());
    const marks = calculationInstruction(calc, 0, 41);
    assert.ok(marks.executed && marks.operation === "read");
    const read = calculationRead(calc, marks.read);
    assert.deepEqual([read.width, read.uses, read.rows, read.contributions], [2, 4, 2, 2]);
    const unpacked = calculationHops(calc).unpacked;
    const links = unpacked.links();
    assert.ok(links.kind === "project");
    const basis = basisItem(x.basis);
    const ev = evaluationItem(x.evaluation);
    const { lab } = unpackInputs();
    const received = transport([lab.C, lab.E, lab.S], ["C", "E", "S"], x.evaluation);
    const proofs = new Map<string, string>();
    for (let i = 0; i < evaluationAuthentications(ev); i++) {
      const auth = evaluationAuthentication(ev, i);
      proofs.set(hex(auth.ref), hex(auth.proof));
    }
    for (const [j, [holder, y, proof]] of ([["E", "e", PROOF_E], ["S", "s", PROOF_S]] as const).entries()) {
      assert.deepEqual(links.contributors[j], [j], "both relations order e before s");
      const k: number = links.contributors[j]![0]!;
      const producers = calculationContributors(calc, marks.read, k);
      assert.equal(producers.length, 1);
      const producer = producers[0]!;
      const key = calculationUse(calc, producer.use).key;
      assert.equal(key, j);
      for (const [member, comp] of (["E", "S"] as const).entries()) {
        const position = read.first + key * read.width + member;
        const use = calculationUse(calc, position);
        const count = comp === holder ? 1 : 0;
        assert.deepEqual([use.read, use.key, use.member, use.rows], [marks.read, key, member, count], comp + " asks about " + y);
        const q = basisRequest(basis, use.entry);
        const request = evaluationRequest(ev, use.entry);
        const ask = at(comp, F("proof", y));
        const expectedQ = qOf(SNAPSHOT["05"], ask);
        assert.equal(received.at[use.entry]!.q, expectedQ);
        assert.deepEqual([q.name, q.index, enc(q.key)], [comp, "proof", arrayItems(expectedQ)[9]]);
        assert.deepEqual([request.name, request.index, enc(request.key), request.strict], [comp, "proof", enc(q.key), true]);
        const { resp } = answerOf(SNAPSHOT["05"], ask);
        const committed = arrayItems(resp);
        assert.ok(q.response.form === "rows");
        const rows = enc(q.response.rows);
        assert.equal(rows, ar(committed[3]!, committed[4]!));
        assert.equal(hex(q.response.commitment), sha(resp));
        // Each crossed request has its own receipt and observation, even on identical empty rows.
        const { z, o, pz, po } = fresh(expectedQ, resp);
        assert.deepEqual(request.authorities.map(a => [hex(a.issuer), hex(a.observer), hex(a.observation)]),
          [[KEYS.K, KEYS.J, sha(o)]]);
        for (const [body, signature] of [[z, pz], [o, po]] as const) {
          assert.deepEqual(received.bodies(sha(body))?.map(hex), [hex(body)]);
          assert.equal(proofs.get(sha(body)), hex(signature));
        }
        if (!count) continue;
        assert.deepEqual(producer, { use: position, row: 0 });
        const row = arrayItems(payloadOf(rows))[producer.row]!;
        assert.equal(payloadOf(enc(unpacked.inputRow(k))), row);
        const got = proofOfRow(arrayItems(row)[1]!);
        assert.equal(got.proof, proof);
        const output = sameOctets(payloadOf(enc(unpacked.resultRow(j))), got.proof);
        assert.deepEqual(output, { ref: got.ref, signer: got.signer });
      }
    }
  });
});

describe("§41: the edit, the withheld delivery and the denied disclosure", () => {
  test("e's last Number plus one modulo 256 in the Basis: rows stay ordered; fresh digests; calculation and verification fail", () => {
    const { x } = ok();
    const last = parseInt(PROOF_E.slice(-2), 16);
    const edited = PROOF_E.slice(0, -2) + ((last + 1) % 256).toString(16).padStart(2, "0");
    const before = evidenceRowP(EVIDENCE[0]!);
    const after = evidenceRowP(EVIDENCE[0]!, edited);
    assert.equal(x.basis.split(before).length, 2, "e's row occurs once in the Basis");
    const basis = x.basis.replace(before, after);
    assert.ok(Buffer.compare(Buffer.from(edited, "hex"), Buffer.from(PROOF_S, "hex")) < 0, "still before s's row");
    assert.equal(stage(basis, GRAPH()), "fail");
    assert.equal(verifyOn({ ...x, basis, replay: claimOf(x.evaluation, basis, x.invocation).replay }).r.ok, false);
  });

  test("withholding S's completed empty proof answer for e: incomplete at instructions[41]; the report fails; E's proof alone cannot fill it", () => {
    const { x } = ok();
    const w = new Set([withheldKey("05", "S", F("proof", "e"))]);
    const p = run("K", w);
    assert.ok(!p.r.outcome.ok);
    assert.deepEqual([p.r.outcome.reason, JSON.stringify(p.r.outcome.site)], ["incomplete", JSON.stringify([["instructions", 41]])]);
    assert.equal(p.r.record, null);
    const v = verifyOn(x, "K", w);
    assert.equal(v.r.ok, false);
    // E's proof of e is still supplied: the recipient answers every other question, and fails here.
    assert.equal(verifyOn(x).r.ok, true);
  });

  test("denying root execution when the selection includes evidence: invalid-binding at the root before any store request", () => {
    for (const [selection, denied] of [[["choice", "evidence"], true], [["choice"], false]] as const) {
      const o = unpackInputs();
      const log: unknown[] = [];
      const seen: Decision[] = [];
      const deny = (d: Decision) => {
        seen.push(d);
        return !(d.kind === "execution" && (d.selection ?? []).includes("evidence"));
      };
      const r = runCalls(o.selection(), o.args(), selection, ["board", "eligible"], "answer", false, null, tableOf(o.lab, log as never), bindOf(), [], deny);
      if (denied) {
        assert.equal(refusal(r.outcome), "invalid-binding []");
        assert.deepEqual(log, [], "no store request");
        assert.equal(seen.length, 1);
      } else {
        assert.ok(r.outcome.ok, "the caller grants the selection without evidence");
      }
    }
  });
});
