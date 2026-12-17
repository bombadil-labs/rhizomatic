// Slice 3.43 (docs/alg2/3-43-restrictions.md): run a pinned program in a supplied context. Check
// every declared site before any request: one execution decision, each slot of every declared
// instance after its restriction, each call's arguments and each read's keys. Program bytes §11,
// programs §§2–4 and 6, invocations §2 and coverage §§2 and 12 (vectors/alg2/).
//
// Every program, argument, result, request and response below is assembled by the hand encoder
// and signer of ./hand.ts, ./policy-fixture.ts, ./calls-fixture.ts, ./slots-fixture.ts and
// ./restrictions-fixture.ts. The first block checks each published length and digest before any
// witness call. The twenty decisions, sites, slots, entries, uses, misses, derivations and counts
// are derived by hand from the vectors, in the comments beside each check; each decision lookup
// below permits only the exact inputs listed in advance.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { demandAt } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { sequenceStep } from "../src/sequence.ts";
import { contributorsAt } from "../src/strict.ts";
import { setSize } from "../src/value.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS } from "../src/internal/sequence.ts";
import { qHex, REF_KEY_T, refKey } from "./hand.ts";
import { arg, call, ECHO, ECHO_IFACE, imp, INSPECT } from "./calls-fixture.ts";
import { qValue } from "./policy-fixture.ts";
import {
  ProgramWork, runBinding, runCall, runComponent, runDecision, runDecisions, runDeclared, runDeclaredInstances, runDerivation, runEntries,
  runEntry, runInstanceDeclared, runInstanceInstruction, runInstances, runResults, runSequence, runStepInstance, runStepInstruction,
  runProgramContext, runStepPosition, runStepSlot,
  type Assignment, type Decision, type Restriction,
} from "../src/program.ts";
import {
  bodyAt, callsFor, clean, column, decl, EMPTY_H, I_T, opd, program, Q_PARAM, store, fileEvidence, HEADER_B, HEADERS_BN, HEADERS_N, hex, MB, mb, N, Q10, Q18, Q19, Q8, Q_BN,
  sha, unhex, type Call,
} from "./slots-fixture.ts";
import { A, COMPARE, D, D_AT, declared, E, five, M, M_AT, PARENT, R, QDB, QDN, RESP_N, tableOf, WINDOW, type Five } from "./restrictions-fixture.ts";
import {
  answered, ARGS, BIND, BOTH, enc, entriesOf, go, graphOf, ins, lazyValue, missesOf, oracle, ORACLE, out, permitAll, ran, refusal, RESTRICT, ROOT,
  SITES, sitesOf, slotAt, slotD, slotsOf, value, WINDOW_GRAPH,
} from "./restrictions-helpers.ts";

// ---------------------------------------------------------------------------------------------
// Published values, by hand

const N_ONLY = clean(HEADERS_N);
const dEvidence = lazyValue(() => five().evidence);
const PUBLISHED = (): [string, string, number, string][] => [
  ["Window", WINDOW, 1_017, "c390d557fd84853b3ba22ab81fa6b917f770c69f6cb19a60f1a07941f4694006"],
  ["D body b", QDB, 89, "33b3d3a04014241bba41df634a33c3f7776a181705ba0793739b29f6a017000f"],
  ["D body n", QDN, 89, "b611d303ae7b7df2a04c62e869c18b63a9a398bb1bdce04c1b6d80cfbc090475"],
  ["D observation Refs, b then n", sha(dEvidence().get(QDB)!.o) + sha(dEvidence().get(QDN)!.o), 64,
    "632805dd9b0ccb202c750825aa680cbf651a5987cb0d711513afa05361b49ee7"],
  ["all questions, first use 18, 8, 19, 10, then D", Q18 + Q8 + Q19 + Q10 + QDB + QDN, 534,
    "e00ba71ae6406a84d4381149ef2bd09e6dc143037b0d695477928eae11ffaa21"],
  ["all responses", clean(EMPTY_H) + clean(HEADER_B) + clean(EMPTY_H) + clean(RESP_N) + clean(EMPTY_H) + clean(RESP_N), 1_143,
    "2b86159432973a202a5f1a254ccb3a8a1b59376a7506110df37ad8e1897912f5"],
  ["original: §10's H", clean(HEADERS_BN), 372, "cc4f2ac2a70f3be9d72283ba5d2eabb98314174b2e04e3758f6c3fc791067305"],
  ["limited: the n-only relation", N_ONLY, 251, "b072300fa4eecb79d6d370968f977d5af9d8f94c6a0362982fa9e0c17035fcb3"],
];

describe("program bytes §11, by hand", () => {
  test("every published length and digest, before any witness call", () => {
    for (const [name, h, octets, digest] of PUBLISHED()) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("a history prefix is 39 octets; each M to D comparison charges 39 + 39 + 4, so two charge 164", () => {
    // The q head, the domain, generation 2, preview.1, three one-octet coordinates, no cutoffs, null.
    const prefix = (c: { source: string; revision: string; boundary: string }) =>
      "8a" + "72" + hex(new TextEncoder().encode("rhizomatic.request")) + "02" + "69" + hex(new TextEncoder().encode("preview.1"))
      + "41" + c.source + "41" + c.revision + "41" + c.boundary + "80" + "f6";
    for (const c of [M_AT, D_AT]) {
      assert.equal(unhex(prefix(c)).length, 39);
      assert.ok(bodyAt(c, mb).startsWith(prefix(c)));
    }
    assert.equal(2 * (39 + 39 + 2 + 2), 164);
  });
  test("delivered: 534 + 1,143 + six receipts, observations and proof pairs + b + two deliveries of n = 7,195", () => {
    const ev = [Q18, Q8, Q19, Q10, QDB, QDN].map((q) => dEvidence().get(q) ?? fileEvidence(q));
    for (const e of ev) assert.deepEqual([e.z.length, e.o.length, e.pz.length + e.po.length], [239, 278, 334]);
    assert.equal(534 + 1_143 + 6 * (239 + 278 + 334) + MB.length + 2 * N.length, 7_195);
  });
});

// ---------------------------------------------------------------------------------------------
// Give the child the keys

describe("program bytes §11: both outputs", () => {
  test("the twenty decisions in order, each permitted only for its exact input", () => {
    for (const labels of [BOTH, ["limited", "original"], ["original"], ["limited"]]) {
      const o = oracle(ORACLE(labels));
      const run = ran(go({ labels, decide: o.decide }));
      assert.equal(o.seen.length, 20, labels.join());
      // Every input is deeply frozen.
      for (const x of o.seen) {
        assert.ok(Object.isFrozen(x));
        for (const v of Object.values(x as object)) if (typeof v === "object" && v !== null) assert.ok(Object.isFrozen(v));
      }
      // The checked decisions remain recoverable on success, as fresh copies.
      assert.equal(runDecisions(run), 20);
      assert.deepEqual(Array.from({ length: 20 }, (_, i) => runDecision(run, i)), ORACLE(labels));
    }
  });

  test("results, reads, slots, components, entries, misses and rows by Ref as in the table", () => {
    const f = five();
    const log: Call[] = [];
    const run = ran(go({ f, log }));
    assert.deepEqual(runResults(run).map((r) => [r.label, r.output, enc(r.value)]), [["original", 0, clean(HEADERS_BN)], ["limited", 1, N_ONLY]]);
    // | 0 | catalog | A,M | 0,1,2,3 | 0,2 | b,n | 2/0/0 | look | M | 1,3 | — | b,n | 2/0/2 | check | D | 4,5 | 0 | n |
    // | 2/1/0 | look | D | 4,5 | 0 | n | 2/1/2 | check | D | 5 | — | n |
    assert.deepEqual(sitesOf(run), ["0", "2/0/0", "2/0/2", "2/1/0", "2/1/2"]);
    assert.deepEqual(slotsOf(run).map((s) => [s.name, s.names]), [["catalog", ["A", "M"]], ["look", ["M"]], ["check", ["D"]], ["look", ["D"]], ["check", ["D"]]]);
    assert.deepEqual(entriesOf(run), [[0, 1, 2, 3], [1, 3], [4, 5], [4, 5], [5]]);
    assert.deepEqual(missesOf(run), [[0, 2], [], [0], [0], []]);
    const rows = Array.from({ length: 5 }, (_, t) => {
      const read = runInstanceInstruction(run, runStepInstance(run, t), runStepInstruction(run, t));
      assert.ok(read.executed);
      return enc(read.value);
    });
    assert.deepEqual(rows, [clean(HEADERS_BN), clean(HEADERS_BN), N_ONLY, N_ONLY, N_ONLY]);
    // Questions in first-use order 18, 8, 19, 10, then D at b and n; each step's questions in demand order.
    const seq = runSequence(run);
    const asked = (t: number) => Array.from({ length: entriesOf(run)[t]!.length }, (_, d) => hex(encodeRequest(demandAt(sequenceStep(seq, t).demands, d).request)));
    assert.deepEqual([0, 1, 2, 3, 4].map(asked), [[Q18, Q8, Q19, Q10], [Q8, Q10], [QDB, QDN], [QDB, QDN], [QDN]]);
    // Callbacks: read 0 makes four entries at A and M; 2/0/2 makes D's two; nothing else is asked.
    assert.deepEqual(log, [...callsFor([["A", Q18], ["M", Q8], ["A", Q19], ["M", Q10]], f.evidence), ...callsFor([["D", QDB], ["D", QDN]], f.evidence)]);
    // Never a receipt for M at D: each D lookup is D's own fresh evidence.
    for (const c of log.filter((x) => x.route === "D" && x.kind === "lookup")) {
      assert.ok([QDB, QDN].some((q) => [sha(f.evidence.get(q)!.o), sha(f.evidence.get(q)!.z)].includes(c.arg)));
    }
    // Row contributors: the n row of 2/0/2 is demand 1, local row 0 of entry 5.
    const read = runInstanceInstruction(run, runStepInstance(run, 2), runStepInstruction(run, 2));
    assert.ok(read.executed);
    assert.deepEqual(contributorsAt(read.read!, 0), [{ demand: 1, row: 0 }]);
  });

  test("Parent passes b and n twice: even the second Compare, D in both slots, receives b from Window's ids", () => {
    const run = ran(go());
    const bn = clean(Q_BN);
    // Window → Parent: ids holds b and n. Parent → out and back: q holds b and n.
    for (const [instance, k] of [[0, 2], [1, 0], [1, 1]] as const) {
      const c = runCall(run, instance, k);
      assert.ok(c.executed);
      assert.deepEqual(c.arguments.map(enc), [bn]);
    }
    // The second Compare's first read sends b to D; its second read sends only n.
    const seq = runSequence(run);
    assert.equal(hex(encodeRequest(demandAt(sequenceStep(seq, 3).demands, 0).request)), QDB);
    assert.equal(setSize(sequenceStep(seq, 4).keys), 1);
  });

  test("entry 5 has three uses: two derive D from catalog's 1 through changes, one from maps' 0 and then M at catalog's 1", () => {
    const run = ran(go());
    assert.equal(runEntries(run), 6);
    assert.deepEqual(runEntry(run, 5), { column: D, name: "D", uses: [[2, 1], [3, 1], [4, 0]] });
    // Declared instances in preorder: root 0, Parent 1, out 2, back 3; all four entered in the same order.
    assert.equal(runDeclaredInstances(run), 4);
    const chains = runEntry(run, 5).uses.map(([t, d]) =>
      runDerivation(run, runInstanceDeclared(run, runStepInstance(run, t)), runStepSlot(run, t), runStepPosition(run, t, d)));
    assert.deepEqual(chains, [
      [[2, 1, 0], [1, 3, 0], [0, 2, 1]],
      [[3, 0, 0], [1, 3, 0], [0, 2, 1]],
      [[3, 1, 0], [1, 2, 0], [0, 2, 1]],
    ]);
    // Each link back: the component D, its parent position and whether it was narrowed there.
    assert.deepEqual([runComponent(run, 3, 1, 0).parent, runComponent(run, 3, 1, 0).narrowed], [0, true]);
    assert.deepEqual([runComponent(run, 1, 2, 0).name, runComponent(run, 1, 2, 0).parent, runComponent(run, 1, 2, 0).narrowed], ["M", 1, false]);
    assert.deepEqual([runComponent(run, 1, 3, 0).name, runComponent(run, 1, 3, 0).parent, runComponent(run, 1, 3, 0).narrowed], ["D", 1, true]);
    assert.deepEqual([runComponent(run, 2, 1, 0).parent, runComponent(run, 2, 1, 0).narrowed], [0, false]);
    // All three uses lead to one answer: the n-only response at D.
    const seq = runSequence(run);
    for (const [t, d] of runEntry(run, 5).uses) assert.equal(hex(encodeRequest(demandAt(sequenceStep(seq, t).demands, d).request)), QDN);
  });

  test("the work of the run, by hand", () => {
    const m = new ProgramWork();
    const g = graphOf(WINDOW, [PARENT, COMPARE], m);
    ran(go({ graph: g, meter: m }));
    const d = m.demands;
    const sq = d.sequence;
    // Programs / declared instances / entered instances: 3 / 4 / 4.
    assert.deepEqual([m.bodiesChecked, m.declaredInstances, m.executedInstances], [3, 4, 4]);
    // Execution / slot / argument / key decisions: 1 / 3 + 4 + 2 + 2 / 3 / 5.
    assert.deepEqual([m.executionDecisions, m.slotDecisions, m.argumentDecisions, m.keyDecisions], [1, 11, 3, 5]);
    // Restrictions / path ordinals / retained members: 3 / 1 + 1 + 2 / 3.
    assert.deepEqual([m.restrictions, m.pathOrdinals, m.retainedMembers], [3, 4, 3]);
    // Trust octets over five columns / comparison octets: 5 × 2 / 2 × (39 + 39 + 4).
    assert.deepEqual([m.trustOctets, m.comparisonOctets], [10, 164]);
    // Two checked projections; executed on 2 + 2 + 1 rows at two occurrences each.
    assert.deepEqual([m.expressions.checked, m.expressions.executed], [4, 10]);
    // 3 + 2 + 3 + 3 instructions; operand rows 6 + 4 + 6 + 4.
    assert.deepEqual([m.executed, m.operandRows], [11, 20]);
    // Five reads of widths 2, 1, 1, 1, 1; uses 4 + 2 + 2 + 2 + 1.
    assert.deepEqual([m.steps, m.widths, sq.uses], [5, 6, 11]);
    assert.deepEqual([sq.useOctets, sq.entries, sq.hits], [979, 6, 5]);
    // Only read 0 and 2/0/2 add strict answers: 4 then 6 entries.
    assert.deepEqual([sq.rowChecks, sq.rowCheckEntries], [2, 10]);
    assert.deepEqual([d.lookups, d.verifications], [12, 12]);
    assert.deepEqual([d.candidates, d.octets], [27, 7_195]);
    // Binding visits: 3 + 3 (root) + 1 parameter, 4 + 2 (Parent), 2 + 3 twice (Compare); parent links: one per retained member.
    assert.deepEqual([m.bindingVisits, m.parentLinks, m.mappings], [23, 3, 4 + 2 + 2]);
  });
});

// ---------------------------------------------------------------------------------------------
// Follow the decision to disclose: every change from the original inputs

describe("program bytes §11: changes", () => {
  test("limited alone runs all five reads and returns only limited; original alone runs read 0 and enters no call", () => {
    const lim = ran(go({ labels: ["limited"] }));
    assert.deepEqual(sitesOf(lim), ["0", "2/0/0", "2/0/2", "2/1/0", "2/1/2"]);
    assert.deepEqual(runResults(lim).map((r) => [r.label, enc(r.value)]), [["limited", N_ONLY]]);
    const log: Call[] = [];
    const meter = new ProgramWork();
    const orig = ran(go({ labels: ["original"], log, meter }));
    assert.deepEqual(sitesOf(orig), ["0"]);
    assert.deepEqual(runResults(orig).map((r) => [r.label, enc(r.value)]), [["original", clean(HEADERS_BN)]]);
    // The same four declared instances are bound; only the root is entered.
    assert.equal(runInstances(orig), 1);
    assert.deepEqual([meter.slotDecisions, meter.mappings], [11, 0]);
    assert.equal(runDeclaredInstances(orig), 4);
    assert.deepEqual([0, 1, 2, 3].map((x) => runDeclared(orig, x).executed), [0, null, null, null]);
    assert.deepEqual(runCall(orig, 0, 2), { executed: false });
    assert.deepEqual(answered(log), [Q18, Q8, Q19, Q10]);
  });

  test("withhold D's empty answer at b: incomplete at 2/0/2, even for limited alone; nothing later is asked", () => {
    for (const labels of [BOTH, ["limited"]]) {
      const log: Call[] = [];
      assert.equal(refusal(go({ labels, f: five({ withhold: QDB }), log })), `incomplete ${ins(2, 0, 2)}`);
      assert.deepEqual(answered(log), [Q18, Q8, Q19, Q10, QDB, QDN]);
    }
    assert.deepEqual(out(go({ labels: ["original"], f: five({ withhold: QDB }) })), [["original", clean(HEADERS_BN)]]);
  });

  test("keep M unchanged at changes with [[1]]: the withheld b now fails at 2/1/2", () => {
    const restrictions: Restriction[] = [[[2], 2, [[1]]], [[2], 3, [[1]]], [[2, 1], 1, [[0, D]]]];
    assert.equal(refusal(go({ restrictions, f: five({ withhold: QDB }) })), `incomplete ${ins(2, 1, 2)}`);
  });

  test("remove the restriction at 2/1 only: the same outputs; the last read uses entry 3 at M", () => {
    const run = ran(go({ restrictions: RESTRICT.slice(0, 2) }));
    assert.deepEqual(out(go({ restrictions: RESTRICT.slice(0, 2) })), [["original", clean(HEADERS_BN)], ["limited", N_ONLY]]);
    assert.deepEqual(entriesOf(run), [[0, 1, 2, 3], [1, 3], [4, 5], [4, 5], [3]]);
    assert.deepEqual(slotsOf(run)[4]!.names, ["M"]);
  });

  test("parent position 1 at 2/1, or no restriction on maps: invalid-binding at 2/1's check, before any question", () => {
    for (const restrictions of [
      [RESTRICT[0]!, RESTRICT[1]!, [[2, 1], 1, [[1, D]]]],
      [RESTRICT[1]!, RESTRICT[2]!],
    ] as Restriction[][]) {
      for (const labels of [BOTH, ["original"]]) {
        const log: Call[] = [];
        assert.equal(refusal(go({ restrictions, labels, log })), `invalid-binding ${slotAt([2, 1], 1)}`);
        assert.deepEqual(log, []);
      }
    }
  });

  test("no restriction on maps and position 1 at 2/1: the same outputs; 2/0/0 reads (A,M); the last D derives from maps' 1", () => {
    const restrictions: Restriction[] = [RESTRICT[1]!, [[2, 1], 1, [[1, D]]]];
    const f = five();
    const log: Call[] = [];
    const run = ran(go({ restrictions, f, log }));
    assert.deepEqual(runResults(run).map((r) => enc(r.value)), [clean(HEADERS_BN), N_ONLY]);
    assert.deepEqual(entriesOf(run), [[0, 1, 2, 3], [0, 1, 2, 3], [4, 5], [4, 5], [5]]);
    assert.deepEqual(missesOf(run)[1], [0, 2]);
    // Both A questions are already covered: the six distinct entries are those of the original run.
    assert.deepEqual(log, [...callsFor([["A", Q18], ["M", Q8], ["A", Q19], ["M", Q10]], f.evidence), ...callsFor([["D", QDB], ["D", QDN]], f.evidence)]);
    assert.deepEqual(runBinding(run, 1, 2), {
      name: "maps", mapping: { parent: 0, call: 2, caller: 2, callerName: "catalog" }, root: 2, rootName: "catalog",
      components: [A, M], names: ["A", "M"], parents: [0, 1], restriction: null,
    });
    assert.deepEqual(runBinding(run, 3, 1).parents, [1]);
    assert.deepEqual(runDerivation(run, 3, 1, 0), [[3, 1, 0], [1, 2, 1], [0, 2, 1]]);
  });

  test("change D's source, revision or trust alone: invalid-binding at instructions[2]/slots[3]", () => {
    for (const change of [{ source: "4e" }, { revision: "03" }, { trust: "09" }]) {
      const f = five();
      const cols = tableOf(f, []);
      const coords = { ...D_AT, ...("source" in change ? { source: change.source } : {}), ...("revision" in change ? { revision: change.revision } : {}) };
      cols[D] = declared(column("D", coords, f.D, []), "trust" in change ? { choice: change.trust } : {});
      for (const labels of [BOTH, ["original"]]) assert.equal(refusal(go({ cols, labels })), `invalid-binding ${slotAt([2], 3)}`, JSON.stringify(change));
    }
  });

  test("denials: ids to Parent at 2, q to the second Compare at 2/1, keys at 2/1/2; each even for original alone", () => {
    const cases: [number[], string][] = [[[5], ins(2)], [[15], ins(2, 1)], [[19], ins(2, 1, 2)], [[15, 19], ins(2, 1)], [[14, 15, 19], ins(2, 0, 2)]];
    for (const [deny, site] of cases) {
      for (const labels of [BOTH, ["original"]]) {
        const log: Call[] = [];
        const o = oracle(ORACLE(labels), new Set(deny));
        assert.equal(refusal(go({ labels, log, decide: o.decide })), `invalid-binding ${site}`);
        assert.deepEqual(log, []);
        // The walk stops at the first denial: nothing later is asked.
        assert.equal(o.seen.length, Math.min(...deny) + 1);
      }
    }
  });

  test("a restriction through instruction 1 of Window, a projection, is a root fault; slot 2 at [2,1] belongs to the call", () => {
    assert.equal(refusal(go({ restrictions: [...RESTRICT, [[1], 0, [[0]]]] })), `invalid-binding ${ROOT}`);
    assert.equal(refusal(go({ restrictions: [...RESTRICT, [[2, 1], 2, [[0]]]] })), `invalid-binding ${ins(2, 1)}`);
  });
});

describe("program bytes §11: deny each site in turn", () => {
  test("original alone: each of the twenty denials refuses at its own site with zero source calls and zero execution", () => {
    for (let i = 0; i < 20; i += 1) {
      const log: Call[] = [];
      const m = new ProgramWork();
      const o = oracle(ORACLE(["original"]), new Set([i]));
      assert.equal(refusal(go({ labels: ["original"], log, decide: o.decide, meter: m })), `invalid-binding ${SITES[i]}`, `decision ${i}`);
      assert.deepEqual(log, []);
      assert.deepEqual([m.executed, m.steps, m.instances, m.executedInstances], [0, 0, 0, 0]);
      assert.equal(o.seen.length, i + 1);
    }
  });
  test("an absent decision denies; any other reply is malformed; an exception propagates", () => {
    assert.equal(refusal(go({ decide: () => undefined })), `invalid-binding ${ROOT}`);
    for (const reply of [1, "true", null, {}, 0]) assert.throws(() => go({ decide: () => reply as unknown as boolean }), TypeError);
    const boom = new Error("host");
    assert.throws(() => go({ decide: () => { throw boom; } }), (e) => e === boom);
  });
});

// ---------------------------------------------------------------------------------------------
// Every variation of §11: keep M or narrow to D at changes and at the last check, both selections,
// and every subset of the six answers withheld.

describe("program bytes §11: 512 assignments", () => {
  test("480 stop at the root read; of the other 32, six stop at 2/0/2, three at 2/1/2 and 23 pass", () => {
    const SIX = [Q18, Q8, Q19, Q10, QDB, QDN];
    const tally = new Map<string, number>();
    for (const changesD of [true, false]) {
      for (const lastD of [true, false]) {
        for (const labels of [["original"], BOTH]) {
          const restrictions: Restriction[] = [[[2], 2, [[1]]], [[2], 3, [changesD ? [1, D] : [1]]], ...(lastD ? [[[2, 1], 1, [[0, D]]] as Restriction] : [])];
          for (let mask = 0; mask < 64; mask += 1) {
            const withheld = SIX.filter((_, i) => (mask >> i) & 1);
            // The hand model: the root read needs all four file answers; D is asked at 2/0/2 when
            // changes is D (b and n), otherwise at 2/1/2 when the last check is D (b and n).
            let expected = "ok";
            if (withheld.some((q) => [Q18, Q8, Q19, Q10].includes(q))) expected = `incomplete ${ins(0)}`;
            else if (labels.length === 2 && withheld.length > 0) {
              if (changesD) expected = `incomplete ${ins(2, 0, 2)}`;
              else if (lastD) expected = `incomplete ${ins(2, 1, 2)}`;
            }
            const f = withheldFive(withheld);
            assert.equal(refusal(go({ labels, restrictions, f })), expected, `${changesD} ${lastD} ${labels} ${mask}`);
            tally.set(expected, (tally.get(expected) ?? 0) + 1);
          }
        }
      }
    }
    assert.deepEqual(Object.fromEntries(tally), {
      [`incomplete ${ins(0)}`]: 480, [`incomplete ${ins(2, 0, 2)}`]: 6, [`incomplete ${ins(2, 1, 2)}`]: 3, ok: 23,
    });
  });
});

/** Five with any set of answers withheld: the answer function returns a null response. */
function withheldFive(withheld: readonly string[]): Five {
  const f = five();
  for (const q of withheld) {
    for (const s of [f.M, f.A, f.D]) {
      const a = s.answers.get(q);
      if (a !== undefined) s.answers.set(q, () => ({ ...(a() as { candidates: readonly Uint8Array[] }), response: null }));
    }
  }
  return f;
}


// ---------------------------------------------------------------------------------------------
// Faults: each a small named test, green here and red on its disposable mutant

describe("faults", () => {
  const ORIGINAL = ["original"];
  const deny = (...sites: [Decision["kind"], number[], number | null][]) => (d: Decision) =>
    !sites.some(([kind, p, o]) => d.kind === kind && JSON.stringify(d.path) === JSON.stringify(p) && ("ordinal" in d ? d.ordinal : null) === o);
  const EMPTY_KEYS = (): [string, ReturnType<typeof value>][] => [["q", value(qValue([]))]];

  test("fault 01: an unused call is decided", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, decide: deny(["argument", [], 2]) })), `invalid-binding ${ins(2)}`);
  });
  test("fault 02: an unused slot is decided", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, decide: deny(["slot", [], 0]) })), `invalid-binding ${slotAt([], 0)}`);
  });
  test("fault 03: an argument the child never reads is still disclosed", () => {
    const parent = clean(program({
      params: [Q_PARAM], imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
      instructions: [decl.ins("c", call("echo", [arg("first", "relation", opd("q")), arg("second", "relation", opd("q"))], [], ["kept"]))],
      outputs: [decl.out("q", I_T, opd("q")), decl.out("kept", I_T, opd("c", "kept"))],
    }));
    const g = graphOf(parent, [ECHO]);
    assert.equal(refusal(runProgramContext(g, ARGS(), ["kept"], null, [], [], [], deny(["argument", [], 0]))), `invalid-binding ${ins(0)}`);
  });
  test("fault 04: an undemanded read is decided", () => {
    const g = graphOf(INSPECT, []);
    const cols = [declared(column("C", { source: "43", revision: "01", boundary: "01" }, store(), []))];
    assert.equal(refusal(runProgramContext(g, [["keys", value(qValue([]))]], ["present"], null, cols, [["catalog", [0]]], [], deny(["key", [], 2]))),
      `invalid-binding ${ins(2)}`);
  });
  test("fault 05: each declared path has its own record and decisions", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, decide: deny(["key", [2, 1], 2]) })), `invalid-binding ${ins(2, 1, 2)}`);
  });
  test("fault 06: paths are call instruction ordinals", () => {
    const o = oracle(ORACLE(ORIGINAL));
    ran(go({ labels: ORIGINAL, decide: o.decide }));
    assert.deepEqual(o.seen.map((d) => (d as Decision).path), ORACLE(ORIGINAL).map((d) => d.path));
  });
  test("fault 07: a descendant is checked before a later sibling", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, decide: deny(["key", [2, 0], 0], ["argument", [2], 1]) })), `invalid-binding ${ins(2, 0, 0)}`);
  });
  test("fault 08: a path through a non-call is a root fault", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, restrictions: [...RESTRICT, [[1], 0, [[0]]]] })), `invalid-binding ${ROOT}`);
  });
  test("fault 09: a missing child slot at a valid path belongs to the call", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, restrictions: [...RESTRICT, [[2, 1], 2, [[0]]]] })), `invalid-binding ${ins(2, 1)}`);
  });
  test("fault 10: host order cannot choose between a call fault and a root fault", () => {
    const mixed: Restriction[] = [[[2, 1], 2, [[0]]], [[1], 0, [[0]]]];
    for (const restrictions of [mixed, mixed.slice().reverse()]) assert.equal(refusal(go({ labels: ORIGINAL, restrictions })), `invalid-binding ${ROOT}`);
  });
  test("fault 11: retained positions index the immediate parent slot", () => {
    assert.equal(refusal(go({ labels: ORIGINAL })), "ok");
  });
  test("fault 12: retained positions must already increase", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, restrictions: [RESTRICT[0]!, [[2], 3, [[1, D], [0]]], RESTRICT[2]!] })), `invalid-binding ${slotAt([2], 3)}`);
  });
  test("fault 13: a resulting name cannot repeat in a slot", () => {
    const bind: Assignment[] = [["lab", [R]], ["engineering", [E]], ["catalog", [M, D]]];
    assert.equal(refusal(go({ labels: ORIGINAL, bind, restrictions: [[[2], 3, [[0, D], [1]]]] })), `invalid-binding ${slotAt([2], 3)}`);
  });
  test("fault 14: a new name alone does not narrow", () => {
    const f = five();
    const cols = [...tableOf(f, []), declared(column("Mx", M_AT, f.M, []))];
    assert.equal(refusal(go({ labels: ORIGINAL, cols, restrictions: [RESTRICT[0]!, [[2], 3, [[1, 5]]]] })), `invalid-binding ${slotAt([2], 3)}`);
  });
  test("fault 15: a narrowing keeps the revision", () => {
    const f = five();
    const cols = [...tableOf(f, []), declared(column("Dr", { ...D_AT, revision: "03" }, f.D, []))];
    assert.equal(refusal(go({ labels: ORIGINAL, cols, restrictions: [RESTRICT[0]!, [[2], 3, [[1, 5]]]] })), `invalid-binding ${slotAt([2], 3)}`);
  });
  test("fault 16: a narrowing keeps the trust choice", () => {
    const f = five();
    const cols = [...tableOf(f, []), declared(column("Dt", D_AT, f.D, []), { choice: "09" })];
    assert.equal(refusal(go({ labels: ORIGINAL, cols, restrictions: [RESTRICT[0]!, [[2], 3, [[1, 5]]]] })), `invalid-binding ${slotAt([2], 3)}`);
  });
  test("fault 17: cutoffs give the complete scope and are never appended or read for permission", () => {
    // changes: M → D1 with cutoffs c1; out's check: D1 → D2 with c2, which does not extend c1.
    const f = five();
    const log: Call[] = [];
    const c1 = [[1, 10n, false]] as const;
    const c2 = [[2, 5n, true]] as const;
    const cols = [...tableOf(f, log), declared({ ...column("D1", M_AT, f.D, log), cutoffs: c1 }), declared({ ...column("D2", M_AT, f.D, log), cutoffs: c2 })];
    assert.throws(() => go({ cols, log, args: [["q", value(qValue([mb]))]], restrictions: [RESTRICT[0]!, [[2], 3, [[1, 5]]], [[2, 0], 1, [[0, 6]]]] }),
      /unlisted q at D2's pins/);
    assert.equal(log.find((c) => c.route === "D2")!.arg, clean(qHex("4d", "02", "01", null, "body", REF_KEY_T, refKey(mb), c2)));
  });
  test("fault 18: the chosen parent is kept", () => {
    const f = five();
    const cols = [...tableOf(f, []), declared(column("M5", { ...M_AT, boundary: "05" }, f.M, []))];
    const r = ran(go({ labels: ORIGINAL, cols, args: EMPTY_KEYS(), bind: [["lab", [R]], ["engineering", [E]], ["catalog", [M, 5]]], restrictions: [[[2], 3, [[1, D]]]] }));
    assert.deepEqual([runBinding(r, 1, 3).parents, runComponent(r, 1, 3, 0).parent, runDecision(r, 9)], [[1], 1, slotD([2], 3, [D], [1])]);
  });
  test("fault 19: an unauthorized combination is refused", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, decide: (d) => !(d.kind === "slot" && d.path.length === 0 && d.columns.length === 2) })),
      `invalid-binding ${slotAt([], 2)}`);
  });
  test("fault 20: a slot decision names the columns after its restriction", () => {
    const o = permitAll();
    ran(go({ labels: ORIGINAL, decide: o.decide }));
    assert.deepEqual(o.seen.filter((d) => d.kind === "slot").map((d) => d.columns), ORACLE().filter((d) => d.kind === "slot").map((d) => (d as { columns: readonly number[] }).columns));
  });
  test("fault 21: a slot decision names the parent positions after its restriction", () => {
    const o = permitAll();
    ran(go({ labels: ORIGINAL, decide: o.decide }));
    assert.deepEqual(o.seen.filter((d) => d.kind === "slot").map((d) => (d as { parents: unknown }).parents),
      ORACLE().filter((d) => d.kind === "slot").map((d) => (d as { parents: unknown }).parents));
  });
  test("fault 22: a key decision names the read's own effective slot", () => {
    const o = permitAll();
    ran(go({ labels: ORIGINAL, decide: o.decide }));
    assert.deepEqual(o.seen.filter((d) => d.kind === "key"), ORACLE().filter((d) => d.kind === "key"));
  });
  test("fault 23: arguments pass unfiltered into a narrowed child", () => {
    const r = ran(go());
    for (const [instance, k] of [[0, 2], [1, 1]] as const) {
      const c = runCall(r, instance, k);
      assert.ok(c.executed);
      assert.deepEqual(c.arguments.map(enc), [clean(Q_BN)]);
    }
  });
  test("fault 24: no store is asked before a later denial", () => {
    const log: Call[] = [];
    assert.equal(refusal(go({ log, decide: deny(["key", [2, 1], 2]) })), `invalid-binding ${ins(2, 1, 2)}`);
    assert.deepEqual(log, []);
  });
  test("fault 25: a narrowed component never borrows its parent's coverage", () => {
    assert.equal(refusal(go({ f: five({ withhold: QDB }) })), `incomplete ${ins(2, 0, 2)}`);
  });
  test("fault 26: one site's permission never serves another", () => {
    assert.equal(refusal(go({ labels: ORIGINAL, decide: deny(["key", [2, 1], 0]) })), `invalid-binding ${ins(2, 1, 0)}`);
  });
  test("fault 27: reads reserve their effective widths", () => {
    assert.equal(refusal(runContextWith(WINDOW_GRAPH(), ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, permitAll().decide, new ProgramWork(),
      PROGRAM_LIMITS, { ...DEFAULT_SEQUENCE_LIMITS, widths: 6 })), "ok");
  });
  test("fault 28: a skipped call is not entered", () => {
    const m = new ProgramWork();
    const r = ran(go({ labels: ORIGINAL, meter: m }));
    assert.deepEqual([runDeclared(r, 1).executed, runDeclared(r, 2).executed, runDeclared(r, 3).executed, m.executedInstances], [null, null, null, 1]);
  });
  test("fault 29: comparison octets accumulate across restrictions", () => {
    assert.throws(() => runContextWith(WINDOW_GRAPH(), ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, permitAll().decide, new ProgramWork(),
      lowered({ ...PROGRAM_LIMITS, comparisonOctets: 163 })), ExecutionLimit);
  });
});
