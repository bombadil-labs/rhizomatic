// Slice 4.29 (docs/alg2/4-29-attribution.md), evidence 3: every output row and every key of §57 followed to
// its instruction, use, key, component and table position, on execution and on a calculation of the
// transported Basis, with the value compared at each hop. The expected hops are those of the model in
// ./attribution-fixture.ts.
//
// What the witness links, and what the reader joins:
//   execution    a report to its demand, coverage, issuers and receipt. A read row to its contributor's
//                demand, entry, response row, supporting body and authored position or proof.
//   calculation  a report or a read row to its use, table entry and, for a read, the row of that entry.
//                A Basis holds typed rows and digests. It holds no body, position evidence or issuer Ref.
//   the reader   joins, after transport,
//                1. table position p of the Basis to request p of the evaluation (one order, 15 §2),
//                2. each authority's observation Ref to an observation body, and the receipt Refs in that
//                   body to receipts,
//                3. a row's own Ref field to the assertion body that has that address, and
//                4. a Header's Ref to the separate proof question at that Ref. Attribution declares no
//                   match between r1 and r3, so no link of the program relates them.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeAssertion } from "../src/assertion.ts";
import { basisRequest } from "../src/basis.ts";
import {
  calculationContributors, calculationEntryUses, calculationInstruction, calculationProbe, calculationProbeReport, calculationProbes, calculationProbeUse, calculationQuestion,
  calculationRange, calculationRead, calculationReads, calculationUse, calculationUseKind, calculationUses,
} from "../src/calculation.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt } from "../src/probe.ts";
import { linkCount, linkEntry, linkPosition } from "../src/produce.ts";
import { verifyProof } from "../src/proof.ts";
import { runInstruction, runProbe, runShared, runStepKind } from "../src/program.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests } from "../src/replay.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { encodeRequest } from "../src/request.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof } from "../src/retain.ts";
import { sharedEntries, sharedEntry, sharedEntryFields, sharedUseCount, sharedUses } from "../src/shared.ts";
import { contributorsAt, inspectStrict, strictDemand, strictMisses, strictRange } from "../src/strict.ts";
import { encodeValuePair } from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { proofOf, refKey, unhex } from "./hand.ts";
import { basisItem, evaluationItem } from "./question-fixture.ts";
import { transport, type Held } from "./reproduce-fixture.ts";
import { arrayItems } from "./retain-fixture.ts";
import { enc, graphOf, refusal } from "./restrictions-helpers.ts";
import {
  ask, ATTRIBUTION, attributionRun, BODY, bs, callsBy, embedded, entriesAt, hex, itemsBy, J, K, KEYS, nameOf, O1_PROOF, outputHex, P_OUTS, PASS, positionsOf, R1, R2,
  R3, R_OUTS, REF, sha, SPECS, storeAt, strictPasses, tableOf, TIMES, tx, ar, type Entry, type Question, type Selected,
} from "./attribution-fixture.ts";

const BOTH = ["Reports", "Full"] as const;
const GRAPH = graphOf(ATTRIBUTION, []);
/** The rows of a standalone Set. */
const rowsOf = (standalone: string) => arrayItems(arrayItems(standalone)[4]!);
const keyRow = (e: Entry) => KEYS[PASS[e.pass]!.param]![e.key]!;
const reportRow = (e: Entry) => ar(tx("S"), tx("complete"), keyRow(e), tx("unknown"));
const cases: readonly (readonly [Selected, Question])[] = BOTH.flatMap((s) => TIMES.map((at) => [s, ask(s, at)] as const));
const title = ([s, o]: (typeof cases)[number]) => `${s} ${o.at === null ? "in history" : `at ${o.at}`}`;

describe("§57 followed on execution", () => {
  for (const c of cases) {
    test(`${title(c)}: every report and every read row, and every key without one`, () => {
      const [, o] = c;
      const es = entriesAt(o.at);
      const at = positionsOf(es);
      const full = strictPasses(o).length > 0;
      // Every route and the decision function are closed once this returns, so nothing below reopens one.
      const p = attributionRun(o);
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      const run = p.r.outcome.run;
      const links = p.r.links!;
      const shared = runShared(run);
      assert.deepEqual([sharedEntries(shared), linkCount(links), sharedUseCount(shared)], [12, 12, full ? 24 : 12]);
      const calls = p.log.length;
      let reports = 0;
      let received = 0;
      PASS.forEach((pass, j) => {
        const mine = es.filter((e) => e.pass === j);
        // The probe p_j.
        const x = runInstruction(run, j);
        assert.ok(x.executed && x.step === j);
        assert.equal(runStepKind(run, j), "probe");
        const pr = runProbe(run, j);
        const fields = inspectReports(pr.reports);
        assert.deepEqual([pr.index, pr.names, fields.rows], [pass.index, ["S"], mine.length]);
        assert.equal(enc(x.value), outputHex(P_OUTS[j]!, es));
        assert.deepEqual(rowsOf(enc(pr.keys)), mine.map(keyRow));
        rowsOf(enc(x.value)).forEach((got, u) => {
          const l = reportAt(pr.reports, u);
          const e = mine[l.key]!;
          assert.deepEqual([l.key, l.component, l.demand], [u, 0, u]);
          assert.equal(got, reportRow(e));
          const entry = sharedEntry(shared, j, "probe", l.demand);
          assert.deepEqual([linkPosition(links, entry), linkEntry(links, at[e.use]!)], [at[e.use], entry]);
          // Both logical uses, probe then read, share the one entry.
          assert.deepEqual(sharedUses(shared, entry), [{ step: j, kind: "probe", demand: u }, ...(full ? [{ step: 8 + j, kind: "read", demand: u }] : [])]);
          // A probe's demand has coverage and no response, even where a later read made the entry strict.
          const d = demandAt(pr.demands, l.demand);
          assert.deepEqual([d.mode, "response" in d], ["probe", false]);
          assert.equal(hex(encodeRequest(d.request)), e.q);
          const cov = inspectCoverage(d.coverage);
          assert.deepEqual([cov.disposition, cov.qualification, hex(cov.digest!)], ["complete", 2, e.digest]);
          // J is silent under K's pin. K spoke under J's pin.
          assert.deepEqual(cov.issuers.map((i) => [hex(i.issuer), hex(i.observer), hex(i.observation.ref), i.receipt === null ? null : hex(i.receipt.ref)]), [
            [J, K, sha(e.evidence.ofJ), null], [K, J, sha(e.evidence.ofK), sha(e.evidence.receipt)],
          ]);
          assert.deepEqual([hex(cov.issuers[0]!.observation.bytes), hex(cov.issuers[1]!.observation.bytes), hex(cov.issuers[1]!.receipt!.bytes)],
            [hex(e.evidence.ofJ), hex(e.evidence.ofK), hex(e.evidence.receipt)]);
          assert.equal(sharedEntryFields(shared, entry).demand.mode, full ? "strict" : "probe");
          reports += 1;
        });
        // The read r_j.
        const y = runInstruction(run, 8 + j);
        assert.equal(y.executed, full);
        if (!y.executed) return;
        assert.ok(y.read !== null && y.step === 8 + j);
        assert.equal(enc(y.value), outputHex(R_OUTS[j]!, es));
        assert.equal(inspectStrict(y.read).index, pass.index);
        assert.deepEqual(strictMisses(y.read), mine.flatMap((e, i) => (e.rows.length === 0 ? [i] : [])));
        const rows = rowsOf(enc(y.value));
        let start = 0;
        mine.forEach((e, i) => {
          // Every key, with rows or not: its range, its demand and its actual response.
          assert.deepEqual([strictRange(y.read!, i), strictDemand(y.read!, i, 0)], [{ start, end: start + e.rows.length }, { demand: i, rows: e.rows.length }]);
          const entry = sharedEntry(shared, 8 + j, "read", i);
          assert.equal(linkPosition(links, entry), at[e.use]);
          const d = sharedEntryFields(shared, entry).demand;
          assert.ok(d.mode === "strict");
          assert.equal(hex(encodeRequest(d.request)), e.q);
          assert.deepEqual([hex(inspectResponse(d.response).bytes), inspectResponse(d.response).rows], [e.response, e.rows.length]);
          e.rows.forEach((want, l) => {
            assert.equal(rows[start + l], ar(keyRow(e), want.value));
            assert.deepEqual(contributorsAt(y.read!, start + l), [{ demand: i, row: l }]);
            const ev = rowEvidence(d.response, l);
            assert.deepEqual([nameOf(hex(ev.ref)), hex(ev.body), ev.position, ev.proof === null ? null : hex(ev.proof)],
              [want.name, hex(BODY[want.name]), want.position, pass.index === "proof" ? O1_PROOF : null]);
            received += 1;
          });
          start += e.rows.length;
        });
        assert.equal(rows.length, start);
      });
      assert.deepEqual([reports, received], [12, !full ? 0 : o.at === 1n ? 7 : 19]);
      // Exactly the derived order: pins and 36 lookups by probe step, then the answers by read step.
      assert.deepEqual(p.log, callsBy(o));
      assert.equal(p.log.length, calls);
    });
  }
});

function checkDelivery(
  calc: ReturnType<typeof calculated>, index: string, row: string, want: Entry["rows"][number],
  delivery: Held, authenticated: ReadonlyMap<string, ReturnType<typeof evaluationAuthentication>>,
) {
  // Reader's join 3: use the declared Ref field and only this entry's delivered bodies.
  const v = arrayItems(arrayItems(row)[1]!);
  const header = index === "author" || index === "body";
  const ref = v[header ? 5 : index === "proof" ? 1 : 2]!.slice(4);
  const body = delivery.candidates.find((b) => sha(b) === ref);
  assert.ok(body, "missing body in this delivery");
  assert.equal(hex(body), hex(BODY[want.name]));
  if (header) {
    // Reader's join 4: find this Header's Ref among the actual proof keys, even on a miss.
    const proofsRead = calculationRead(calc, 3);
    const key = rowsOf(enc(proofsRead.keys)).indexOf(refKey(ref));
    assert.ok(key >= 0);
    const range = calculationRange(calc, 3, key);
    const matches = rowsOf(enc(proofsRead.value)).slice(range.start, range.end);
    assert.equal(matches.length, want.name === "O1" ? 1 : 0);
    if (matches.length) assert.equal(arrayItems(matches[0]!)[0], refKey(ref));
  } else if (index === "proof") {
    // The 167-octet proof has a two-octet byte string head.
    const proof = arrayItems(v[0]!)[1]!.slice(4);
    assert.equal(proof, O1_PROOF);
    const signed = verifyProof(body, unhex(proof));
    assert.ok(signed.ok && signed.supportsAuthor);
    assert.deepEqual([bs(hex(signed.signer)), hex(signed.ref)], [v[2], ref]);
    assert.ok(!authenticated.has(ref));
  } else {
    // These five authored positions all have a one-octet numerator.
    const position = Number.parseInt(arrayItems(v[1]!)[0]!, 16);
    assert.equal(position, want.position);
    const pointers = arrayItems(arrayItems(hex(body))[7]!);
    const [role, target, context] = arrayItems(pointers[position]!);
    assert.deepEqual([role, target, context === "f6" ? "80" : ar(context!)], [v[3], v[4], v[0]]);
  }
}

describe("§57 followed on a calculation after transport", () => {
  for (const c of cases) {
    test(`${title(c)}: every report, row and key through its use and table entry, then to the evidence`, () => {
      const [, o] = c;
      const es = entriesAt(o.at);
      const at = positionsOf(es);
      const full = strictPasses(o).length > 0;
      const x = itemsBy(o);
      const basis = basisItem(x.basis);
      const calc = calculated(x.basis, GRAPH);
      assert.deepEqual([calculationProbes(calc), calculationReads(calc), calculationUses(calc)], [8, full ? 8 : 0, full ? 24 : 12]);
      const evaluation = evaluationItem(x.evaluation);
      assert.equal(evaluationRequests(evaluation), 12);
      const received = transport([storeAt(o.at)], ["S"], x.evaluation);
      const proofs = Array.from({ length: evaluationAuthentications(evaluation) }, (_, a) => evaluationAuthentication(evaluation, a));
      const authenticated = new Map(proofs.map((a) => [hex(a.ref), a]));
      assert.deepEqual([proofs.length, authenticated.size], [36, 36]);
      // Open the observation or receipt named by this Ref with its own transported proof.
      const statement = (ref: string, signer: string) => {
        const body = received.bodies(ref)?.[0];
        assert.ok(body && sha(body) === ref);
        const auth = authenticated.get(ref);
        assert.ok(auth && hex(auth.signer) === signer);
        const signed = verifyProof(body, auth.proof);
        assert.ok(signed.ok && signed.supportsAuthor);
        const decoded = decodeAssertion(body);
        assert.ok(decoded.ok);
        const payload = decoded.body.pointers[0]!.target;
        assert.ok(payload.kind === "bytes");
        return arrayItems(hex(payload.contents));
      };
      es.forEach((e) => {
        const t = at[e.use]!;
        assert.deepEqual(calculationEntryUses(calc, t), full ? [e.use, e.use + 12] : [e.use]);
        // Both response forms: the rows for a strict entry, the digest for a commitment.
        const r = basisRequest(basis, t);
        const q = calculationQuestion(calc, t);
        assert.deepEqual([r.name, r.index, hex(encodeValuePair(r.key).bytes), q.component, q.name, q.index, q.at, q.qualification], ["S", e.index, e.keyPair, 0, "S", e.index, o.at, 2]);
        assert.deepEqual([hex(encodeValuePair(q.key).bytes), hex(q.source), hex(q.boundary), q.cutoffs, q.profile],
          [e.keyPair, "53", "50", [], "preview.1"]);
        assert.deepEqual(q.issuers.map((i) => [hex(i.key), i.spoke]), [[J, false], [K, true]]);
        if (full) assert.ok(r.response.form === "rows" && hex(encodeValuePair(r.response.rows).bytes) === embedded(e.response) && hex(r.response.commitment) === e.digest);
        else assert.ok(r.response.form === "commitment" && hex(r.response.commitment) === e.digest);
        // Reader's joins 1 and 2: request t of the evaluation, its pins, then bodies by Ref.
        const w = evaluationRequest(evaluation, t);
        assert.deepEqual([w.name, w.index, hex(encodeValuePair(w.key).bytes), w.strict], ["S", e.index, e.keyPair, full]);
        assert.deepEqual(w.authorities.map((a) => [hex(a.issuer), hex(a.observer), hex(a.observation)]), [[J, K, sha(e.evidence.ofJ)], [K, J, sha(e.evidence.ofK)]]);
        const [silent, spoke] = w.authorities.map((a) => statement(hex(a.observation), hex(a.observer)));
        assert.deepEqual(silent, [e.q, bs(J), "4158", "80"]);
        const members = arrayItems(spoke![3]!);
        assert.deepEqual(spoke, [e.q, bs(K), "4157", ar(bs(sha(e.evidence.receipt)))]);
        assert.deepEqual(statement(members[0]!.slice(4), K), [e.q, "02", bs(e.digest)]);
      });
      PASS.forEach((pass, j) => {
        const mine = es.filter((e) => e.pass === j);
        const i1 = calculationInstruction(calc, 0, j);
        assert.ok(i1.executed && i1.operation === "probe" && i1.probe === j);
        const pr = calculationProbe(calc, j);
        assert.deepEqual([pr.index, pr.instruction, pr.first, pr.uses, pr.reports, enc(pr.value)], [pass.index, j, mine[0]!.use, mine.length, mine.length, outputHex(P_OUTS[j]!, es)]);
        rowsOf(enc(pr.value)).forEach((got, u) => {
          const l = calculationProbeReport(calc, j, u);
          const e = mine[l.key]!;
          assert.deepEqual([l.use, l.member, got], [e.use, 0, reportRow(e)]);
          assert.equal(calculationUseKind(calc, l.use), "probe");
          assert.deepEqual(calculationProbeUse(calc, l.use), { probe: j, key: u, member: 0, component: 0, entry: at[e.use], form: full ? "rows" : "commitment", report: u });
        });
        const i2 = calculationInstruction(calc, 0, 8 + j);
        assert.equal(i2.executed, full);
        if (!i2.executed) return;
        assert.ok(i2.operation === "read" && i2.read === j);
        const rd = calculationRead(calc, j);
        assert.deepEqual([rd.index, rd.instruction, rd.first, rd.uses, enc(rd.value)], [pass.index, 8 + j, 12 + mine[0]!.use, mine.length, outputHex(R_OUTS[j]!, es)]);
        const rows = rowsOf(enc(rd.value));
        let start = 0;
        mine.forEach((e, i) => {
          assert.deepEqual(calculationRange(calc, j, i), { start, end: start + e.rows.length });
          assert.equal(calculationUseKind(calc, 12 + e.use), "read");
          const use = calculationUse(calc, 12 + e.use);
          assert.deepEqual(use, { read: j, key: i, member: 0, component: 0, entry: at[e.use], rows: e.rows.length });
          const { entry } = use;
          const form = basisRequest(basis, entry).response;
          assert.ok(form.form === "rows");
          const own = rowsOf(enc(form.rows));
          const delivery = received.held(entry);
          assert.ok(delivery.response && hex(delivery.response) === e.response);
          assert.equal(own.length, e.rows.length, "a miss is a present, typed empty response");
          e.rows.forEach((want, l) => {
            const producers = calculationContributors(calc, j, start + l);
            assert.deepEqual(producers, [{ use: 12 + e.use, row: l }]);
            const row = own[producers[0]!.row]!;
            assert.deepEqual([row, rows[start + l]], [ar(keyRow(e), want.value), ar(keyRow(e), want.value)]);
            checkDelivery(calc, rd.index, row, want, delivery, authenticated);
          });
          start += e.rows.length;
        });
      });
    });
  }
});

describe("§57's questions, followed", () => {
  const run = (at: (typeof TIMES)[number]) => {
    const p = attributionRun(ask("Full", at));
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const read = (j: number) => {
      const x = runInstruction((p.r.outcome as { run: Parameters<typeof runInstruction>[0] }).run, 8 + j);
      assert.ok(x.executed && x.read !== null);
      return x.read;
    };
    const evidence = (j: number, demand: number, l: number) => {
      const d = demandAt(inspectStrict(read(j)).demands, demand);
      assert.ok(d.mode === "strict");
      return rowEvidence(d.response, l);
    };
    return { p, read, evidence };
  };

  test("two versions at L from three bodies, at their authored positions", () => {
    for (const [at, want] of [[null, 3], [0n, 3], [1n, 2]] as const) {
      const { read, evidence } = run(at);
      const rows = rowsOf(enc(inspectStrict(read(0)).value)).map((r) => arrayItems(arrayItems(r)[1]!));
      assert.equal(rows.length, want);
      const seen = rows.map((r, l) => {
        const ev = evidence(0, 0, l);
        const name = nameOf(hex(ev.ref));
        // The authored pointer at that position has this very role and target.
        const [role, target, context] = SPECS[name].pointers[ev.position!]!;
        assert.deepEqual([r[0], r[1], r[2], r[3], r[4]], [context === null ? "80" : ar(tx(context)), ar(ev.position === 0 ? "00" : "04", "01"), bs(REF[name]), tx(role), target]);
        return [name, ev.position, arrayItems(target)[3]];
      });
      const [c1, c2] = [arrayItems(SPECS.O1.pointers[0]![1])[3], arrayItems(SPECS.O2.pointers[0]![1])[3]];
      assert.deepEqual(seen, [["O2", 0, c2], ["O1", 0, c1], ["O3", 4, c1]].slice(0, want));
      assert.equal(new Set(seen.map((x) => x[2])).size, 2, "two versions");
    }
  });

  test("three Headers name K; only O1's own proof question has a proof, and it is none of the 36 authentications", () => {
    const { p, read, evidence } = run(0n);
    const headers = rowsOf(enc(inspectStrict(read(1)).value)).map((r) => arrayItems(arrayItems(r)[1]!));
    assert.deepEqual(headers.map((h) => [h[0], nameOf(h[5]!.slice(4))]), [[bs(K), "O2"], [bs(K), "O1"], [bs(K), "O3"]]);
    const answered = headers.map((h, l) => {
      const ref = h[5]!.slice(4);
      assert.equal(hex(evidence(1, 0, l).ref), ref);
      // Reader's join 4: the Header's Ref is a key of r3. The program itself relates r1 and r3 nowhere.
      const i = [R2, R1, R3].indexOf(ref);
      const { start, end } = strictRange(read(3), i);
      if (start === end) return [nameOf(ref), null];
      const [media, proofRef, signer] = arrayItems(arrayItems(rowsOf(enc(inspectStrict(read(3)).value))[start]!)[1]!);
      const ev = rowEvidence((demandAt(inspectStrict(read(3)).demands, i) as { response: Parameters<typeof rowEvidence>[0] }).response, 0);
      assert.deepEqual([arrayItems(media!)[1], proofRef, signer], [bs(O1_PROOF), bs(ref), bs(K)]);
      assert.deepEqual([hex(ev.proof!), hex(ev.body), ev.position], [O1_PROOF, hex(BODY.O1), null]);
      assert.equal(O1_PROOF, proofOf(K, R1, O1_PROOF.slice(-128)), "the proof names K and O1's Ref");
      return [nameOf(ref), hex(ev.proof!)];
    });
    assert.deepEqual(answered, [["O2", null], ["O1", O1_PROOF], ["O3", null]]);
    // The 36 authentications: K and J sign receipts and observations. None is a proof of a claim here.
    const evaluation = replayRecordEvaluation(p.r.record!);
    assert.equal(evaluationAuthentications(evaluation), 36);
    const statements = Array.from({ length: 36 }, (_, a) => hex(evaluationAuthentication(evaluation, a).proof));
    assert.equal(statements.includes(O1_PROOF), false);
    assert.ok(statements.every((s) => [R1, R2, R3].every((r) => !s.includes(r))));
    // Two are by K for every q, one by J.
    assert.deepEqual([statements.filter((s) => s.includes(bs(K))).length, statements.filter((s) => s.includes(bs(J))).length], [24, 12]);
    for (let t = 0; t < 12; t += 1) {
      const { demand } = replayRecordEntry(p.r.record!, t);
      const cov = inspectCoverage(demand.coverage);
      const mine = [replayRecordProof(p.r.record!, t, 0, "observation", 0), replayRecordProof(p.r.record!, t, 1, "observation", 0), replayRecordProof(p.r.record!, t, 1, "receipt", 0)];
      assert.deepEqual(mine.map((a) => statements[a]), [cov.issuers[0]!.observation.proofs[0]!, cov.issuers[1]!.observation.proofs[0]!, cov.issuers[1]!.receipt!.proofs[0]!].map(hex));
      assert.throws(() => replayRecordProof(p.r.record!, t, 0, "receipt", 0), RangeError, "silence has no receipt");
    }
  });

  test("the four incoming questions reach O3's authored positions, and at 1 give four distinct empty responses", () => {
    const positions = (at: (typeof TIMES)[number]) => {
      const { read, evidence } = run(at);
      return [4, 5, 6, 7].map((j) => Array.from({ length: inspectStrict(read(j)).rows }, (_, l) => {
        const ev = evidence(j, 0, l);
        assert.equal(nameOf(hex(ev.ref)), "O3");
        return ev.position;
      }));
    };
    assert.deepEqual([positions(null), positions(0n), positions(1n)], [[[1, 2, 0, 3], [2, 0], [1, 2], [2]], [[1, 2, 0, 3], [2, 0], [1, 2], [2]], [[], [], [], []]]);
    // rt and ct agree in row count, key pair length and q length. Their keys, questions, rows, answers and entries differ.
    const [rt, ct] = [entriesAt(0n)[9]!, entriesAt(0n)[10]!];
    assert.deepEqual([rt.rows.length, rt.keyPair.length, rt.q.length], [ct.rows.length, ct.keyPair.length, ct.q.length]);
    assert.ok(rt.keyPair !== ct.keyPair && rt.q !== ct.q && rt.digest !== ct.digest);
    assert.deepEqual([tableOf(entriesAt(0n)).indexOf(rt), tableOf(entriesAt(0n)).indexOf(ct)], [5, 6]);
    const { read } = run(1n);
    const empty = [4, 5, 6, 7].map((j) => enc(inspectStrict(read(j)).value));
    assert.deepEqual([new Set(empty).size, new Set(empty.map((h) => arrayItems(h)[3])).size, empty.map((h) => arrayItems(h)[4])], [4, 4, ["80", "80", "80", "80"]]);
  });

  test("R3 stays a key at 1: a completed body miss and proof miss, each its own entry", () => {
    const { p, read } = run(1n);
    assert.deepEqual([strictMisses(read(2)), strictMisses(read(3))], [[2], [0, 2]]);
    assert.deepEqual([strictRange(read(2), 2), strictRange(read(3), 2)], [{ start: 2, end: 2 }, { start: 1, end: 1 }]);
    const shared = runShared((p.r.outcome as { run: Parameters<typeof runShared>[0] }).run);
    assert.deepEqual([[10, 2], [11, 0], [11, 2]].map(([step, d]) => linkPosition(p.r.links!, sharedEntry(shared, step!, "read", d!))), [3, 9, 11]);
    // At 0 the same key had its Header, and the proof misses were the same.
    const zero = run(0n);
    assert.deepEqual([strictMisses(zero.read(2)), strictMisses(zero.read(3))], [[], [0, 2]]);
  });
});
