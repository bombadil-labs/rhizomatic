// Slice 3.44 (docs/alg2/3-44-threshold.md), program bytes §12: At1 and At2 over the Withdraw
// stores. Every expected value, length, digest, question, response and count below is derived by
// hand in ./threshold-fixture.ts or in the comments here, and checked against the published
// vectors before any witness call; the witness is never consulted for an expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { demandAt } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { sequenceStep, sequenceSteps } from "../src/sequence.ts";
import { contributorsAt, inspectStrict, strictValue } from "../src/strict.ts";
import { encodeValue, setSize, type Value } from "../src/value.ts";
import {
  checkProgram, programInstruction, programPin, ProgramWork, runCall, runChild, runInstance, runInstanceInstruction, runInstances,
  runOperand, runProgramContext, runProgramSlots, runResults, runSequence,
  type Decision, type ProgramGraph, type ProgramRun, type RunProgramResult,
} from "../src/program.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { POLICY } from "./calls-fixture.ts";
import { graphOf, ins, lazyValue, refusal, sitesOf, value } from "./restrictions-helpers.ts";
import {
  allow, AT1, AT2, BIND, BUDGET, callsOf, CANDIDATES, CANDS, CONCATENATIONS, fileEvidenceOf, freshM, G, headers, hex, J, K, M03, ma, mb,
  n, PIN_AT1, PIN_AT2, proofs, Q03, QS, QS7, REPORT, RESPONSE_OCTETS, RESPONSES, RESPS, sha, stores, storesAt7, tableOf, unhex, V12,
  VALUE_TABLE, withSigned, type Call, type Stores,
} from "./threshold-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

const enc = (v: Value) => hex(encodeValue(v).bytes);
type Edition = 1 | 2 | 3;
const GRAPHS = {
  1: lazyValue(() => graphOf(AT1, [POLICY])),
  2: lazyValue(() => graphOf(AT2, [POLICY])),
};
const SIGNED_GRAPHS = {
  1: lazyValue(() => graphOf(withSigned(AT1), [POLICY])),
  2: lazyValue(() => graphOf(withSigned(AT2), [POLICY])),
};
const BAN = [mb, ma, n];
const argsOf = (edition: Edition = 1, allowed: readonly string[] | null = BAN): [string, Value][] => [
  ["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[edition])],
  ...(allowed === null ? [] : [["allow", value(allow(allowed))] as [string, Value]]),
];
const permit = () => true;
interface Go {
  at?: 1 | 2;
  graph?: ProgramGraph;
  edition?: Edition;
  allowed?: readonly string[] | null;
  labels?: readonly string[];
  s?: Stores;
  log?: Call[];
  meter?: ProgramWork;
  clock?: bigint | null;
  m?: { source: string; revision: string; boundary: string };
  decide?: (d: Decision) => boolean | undefined;
  guard?: () => void;
}
const go = (o: Go = {}): RunProgramResult => runProgramContext(
  o.graph ?? GRAPHS[o.at ?? 1](), argsOf(o.edition ?? 1, o.allowed === undefined ? BAN : o.allowed), o.labels ?? ["support", "verdicts"],
  o.clock ?? null, tableOf(o.s ?? stores(), o.log ?? [], { ...(o.m === undefined ? {} : { m: o.m }), ...(o.guard === undefined ? {} : { guard: o.guard }) }),
  BIND, [], o.decide ?? permit, o.meter);
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (run: ProgramRun) => runResults(run).map((x) => [x.label, enc(x.value)]);
/** The instruction ordinals an instance executed, calls included. */
const executedOf = (run: ProgramRun, instance: number): number[] => {
  const plan = runInstance(run, instance).plan;
  const k: number[] = [];
  for (let i = 0; ; i += 1) {
    let f;
    try {
      f = programInstruction(plan, i);
    } catch {
      break;
    }
    const executed = f.operation === "call" ? runCall(run, instance, i).executed : runInstanceInstruction(run, instance, i).executed;
    if (executed) k.push(i);
  }
  return k;
};
/** Every question of every step, in step and demand order. */
const askedOf = (run: ProgramRun): string[] => {
  const seq = runSequence(run);
  const outq: string[] = [];
  for (let t = 0; t < sequenceSteps(seq); t += 1) {
    const step = sequenceStep(seq, t);
    for (let d = 0; d < step.names.length * setSize(step.keys); d += 1) outq.push(hex(encodeRequest(demandAt(step.demands, d).request)));
  }
  return outq;
};
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const op = (run: ProgramRun, k: number, instance = 0) => {
  const f = runInstanceInstruction(run, instance, k);
  assert.ok(f.executed);
  return f;
};

// ---------------------------------------------------------------------------------------------
// By hand, before any witness call

describe("program bytes §12, by hand", () => {
  test("At1 and At2: 3,984 octets each, the published pins, one different octet at 3306 (1 then 2)", () => {
    const a = unhex(AT1);
    const b = unhex(AT2);
    assert.deepEqual([a.length, PIN_AT1], [3_984, "4fe23b64a8b1c48b4bf3447066b9755d02a3a6fd25fab5d135f20c0bfa4b0ff7"]);
    assert.deepEqual([b.length, PIN_AT2], [3_984, "81ac46ad2b786e40529178b156673b799f0249ae4f4ec7c64ea25ad208f4f024"]);
    const differ = range(0, a.length).filter((i) => a[i] !== b[i]);
    assert.deepEqual(differ, [3306]);
    // The numerator of [1,[n,1]] at instruction 28: 01 in At1 and 02 in At2.
    assert.deepEqual([a[3306], b[3306]], [1, 2]);
  });
  test("every value of §12's table, by hand", () => {
    for (const [name, h, octets, digest] of VALUE_TABLE()) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
  });
  test("the four concatenations: 978 question, 320 pin, 3,252 response and 978 Time(7) octets", () => {
    for (const [name, h, octets, digest] of CONCATENATIONS()) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    assert.deepEqual(RESPS.map((r) => unhex(r).length), RESPONSE_OCTETS);
  });
  test("delivered octets: 978 question + 3,252 response octets + 10 receipts, observations and proof pairs + 12 bodies = 15,084", () => {
    let evidence = 0;
    for (const x of QS) {
      const ev = fileEvidenceOf(x);
      evidence += ev.z.length + ev.o.length + ev.pz.length + ev.po.length;
    }
    let bodies = 0;
    for (const c of CANDS) for (const body of c) bodies += body.length;
    // O1 three times, E once, both mappings twice for the incoming answers and once each for body and proof.
    assert.equal(CANDS.reduce((s, c) => s + c.length, 0), 12);
    // The counter takes each expected q, each strict response and every candidate (3.20 DemandsWork.octets).
    assert.equal(978 + 3_252 + evidence + bodies, 15_084);
    // Candidates: 12 bodies plus two bodies and two proofs from each of 10 coverage lookups.
    assert.equal(12 + 10 * 4, 52);
  });
});

// ---------------------------------------------------------------------------------------------
// The full run

describe("program bytes §12: the full run on either root", () => {
  for (const at of [1, 2] as const) {
    test(`At${at}: both outputs, verdicts first; the ten entries in order; the work of the totals table`, () => {
      const m = new ProgramWork();
      const graph = graphOf(at === 1 ? AT1 : AT2, [POLICY], m);
      const s = stores();
      const log: Call[] = [];
      const run = ran(go({ graph, s, log, meter: m }));
      assert.deepEqual(out(run), [["verdicts", V12.verdicts(true)], ["support", V12.support([mb, ma])]]);
      // Sites 1/0, 1/1, 2, 7, 13, 18, 19 with entries 0, 1, 2, 3, 4–5, 6–7, 8–9 in that order.
      assert.deepEqual(sitesOf(run), ["1/0", "1/1", "2", "7", "13", "18", "19"]);
      assert.deepEqual(askedOf(run), QS);
      assert.deepEqual(log, callsOf(QS, s.evidence));
      const d = m.demands;
      const sq = d.sequence;
      // Programs / entered instances: 2 / 2.
      assert.deepEqual([m.graphBodies, m.executedInstances], [2, 2]);
      // Execution / slot / argument / key decisions: 1 / 4 + 1 / 1 / 5 + 2.
      assert.deepEqual([m.executionDecisions, m.slotDecisions, m.argumentDecisions, m.keyDecisions], [1, 5, 1, 7]);
      // Checked / executed occurrences: 164 + 37 / 2 + 38 + 17 + 4 + 7 + 2 + 11 + 4 + 2 + 9 + 10 + 34 + 34 + 12 + 8 + 10 + 28
      // + 8 + 5 + 3 + 7 + 12 + 4 + 14 + 20 + 10 (see the derivation in the next test).
      assert.deepEqual([m.expressions.checked, m.expressions.executed], [201, 315]);
      // 31 root instructions (all but roles) and six in the policy; operand rows by instruction below.
      assert.deepEqual([m.executed, m.operandRows], [37, 67]);
      // Expanded result nodes of 4, 9, 10 and 27: 25 + 25 + 50 + 22.
      assert.equal(m.resultNodes, 122);
      assert.deepEqual([m.steps, m.widths, m.assemblies], [7, 7, 7]);
      assert.deepEqual([sq.uses, sq.entries, sq.useOctets], [10, 10, 978]);
      assert.deepEqual([sq.rowChecks, sq.rowCheckEntries], [7, 34]);
      assert.deepEqual([d.lookups, d.verifications], [20, 23]);
      assert.deepEqual([d.candidates, d.octets], [52, 15_084]);
      // Rejected candidates: none.
      assert.equal(d.response.refused, 0);
      assert.deepEqual(executedOf(run, 0), [...range(0, 23), ...range(24, 32)]);
      assert.deepEqual(executedOf(run, 1), range(0, 6));
    });
  }

  test("executed occurrences per instruction, by hand: 315 in all, 305 without 31", () => {
    const run = ran(go());
    // Short-circuit and: a false first test costs 6, a full test 11. The child: v 14, m 7, w 11, d 5 and the argument 1.
    const byHand: Record<number, number> = {
      0: 2, 1: 38, 3: 6 + 11, 4: 4, 5: 4 + 3, 6: 2, 8: 11, 9: 4, 10: 2, 11: 9, 12: 10, 14: 6 + 6 + 11 + 11, 15: 11 + 11 + 6 + 6, 16: 12,
      17: 8, 20: 10, 21: 28, 22: 8, 24: 2 + 3, 25: 2 + 1, 26: 7, 27: 12, 28: 4, 29: 12 + 2, 30: 20, 31: 10,
    };
    let total = 0;
    for (const k of executedOf(run, 0)) {
      const f = programInstruction(runInstance(run, 0).plan, k);
      const used = f.operation === "call" ? (runCall(run, 0, k) as { occurrences: number }).occurrences : op(run, k).occurrences;
      const child = f.operation === "call" ? executedOf(run, 1).reduce((s, j) => s + op(run, j, 1).occurrences, 0) : 0;
      assert.equal(used + child, byHand[k] ?? 0, `instruction ${k}`);
      total += used + child;
    }
    assert.equal(total, 315);
    assert.equal(total - byHand[31]!, 305);
  });

  test("support alone omits 31: 305 occurrences and 65 operand rows; a alone 285/60 (At1) and 268/57 (At2); none 254/53; edition 03 229/52", () => {
    const work = (o: Go) => {
      const m = new ProgramWork();
      ran(go({ ...o, meter: m }));
      return [m.expressions.executed, m.operandRows];
    };
    assert.deepEqual(work({ labels: ["support"] }), [305, 65]);
    assert.deepEqual(work({ allowed: [ma] }), [285, 60]);
    assert.deepEqual(work({ at: 2, allowed: [ma] }), [268, 57]);
    assert.deepEqual(work({ allowed: [] }), [254, 53]);
    assert.deepEqual(work({ edition: 3 }), [229, 52]);
  });

  test("every selection, allow subset and edition on both graphs: bytes, labels, instructions, calls and requests", () => {
    const subsets: string[][] = [];
    for (let mask = 0; mask < 8; mask += 1) subsets.push(BAN.filter((_, i) => (mask >> i) & 1));
    const selections = [["support", "verdicts"], ["verdicts", "support"], ["support"], ["verdicts"]];
    for (const at of [1, 2] as const) {
      for (const edition of [1, 2, 3] as const) {
        for (const allowed of subsets) {
          // Standing keeps the acts of d (b, a) that allow names; n never reaches d.
          const standing = [mb, ma].filter((r) => allowed.includes(r));
          const counted = edition === 3 ? 0 : standing.length;
          const kept = counted >= at ? standing : [];
          for (const labels of selections) {
            const s = stores();
            const log: Call[] = [];
            const run = ran(go({ at, edition, allowed, labels, s, log }));
            const expected: [string, string][] = [];
            if (labels.includes("verdicts")) expected.push(["verdicts", V12.verdicts(kept.length > 0)]);
            if (labels.includes("support")) expected.push(["support", V12.support(kept)]);
            const name = `At${at} edition 0${edition} allow ${allowed.length} ${labels.join()}`;
            assert.deepEqual(out(run), expected, name);
            assert.equal(enc(op(run, 27).value), V12.counts(counted), name);
            assert.deepEqual(executedOf(run, 0), [...range(0, 23), ...range(24, labels.includes("verdicts") ? 32 : 31)], name);
            assert.deepEqual(executedOf(run, 1), range(0, 6), name);
            assert.deepEqual(log, callsOf(QS, s.evidence), name);
            assert.deepEqual(askedOf(run), QS, name);
          }
        }
      }
    }
  });

  test("the extra output signed: alone it runs 12–22 and returns b,a; the whole program still checks and every flow asks", () => {
    for (const at of [1, 2] as const) {
      const graph = SIGNED_GRAPHS[at]();
      const s = stores();
      const log: Call[] = [];
      const m = new ProgramWork();
      const run = ran(go({ graph, labels: ["signed"], s, log, meter: m }));
      assert.deepEqual(out(run), [["signed", V12.signed([mb, ma])]]);
      assert.deepEqual(executedOf(run, 0), range(12, 23));
      assert.equal(runInstances(run), 1);
      assert.deepEqual(askedOf(run), QS.slice(4));
      // Only M is asked, entries 4–9.
      assert.ok(log.every((c) => c.route === "M"));
      // Every declared flow still requires permission: 1 / 5 / 1 / 7.
      assert.deepEqual([m.executionDecisions, m.slotDecisions, m.argumentDecisions, m.keyDecisions], [1, 5, 1, 7]);
      // All three outputs in declaration order.
      const all = ran(go({ graph, labels: ["signed", "support", "verdicts"] }));
      assert.deepEqual(out(all), [["verdicts", V12.verdicts(true)], ["support", V12.support([mb, ma])], ["signed", V12.signed([mb, ma])]]);
    }
  });

  test("runProgramSlots on the same graph gives the same results, requests and work", () => {
    for (const at of [1, 2] as const) {
      const s = stores();
      const log: Call[] = [];
      const m = new ProgramWork();
      const run = ran(runProgramSlots(GRAPHS[at](), argsOf(1, BAN), ["verdicts", "support"], null, tableOf(s, log), BIND, m));
      assert.deepEqual(out(run), [["verdicts", V12.verdicts(true)], ["support", V12.support([mb, ma])]]);
      assert.deepEqual(log, callsOf(QS, s.evidence));
      assert.deepEqual([m.expressions.executed, m.operandRows, m.resultNodes], [315, 67, 122]);
      // No decisions outside a context.
      assert.equal(m.executionDecisions + m.slotDecisions + m.argumentDecisions + m.keyDecisions, 0);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Trace

// Forbid both data and permission callbacks while following the retained links.
function runForInspection(): ProgramRun {
  let armed = false;
  const guard = () => { if (armed) assert.fail("inspection invoked a host callback"); };
  const run = ran(go({ guard, decide: () => { guard(); return true; } }));
  armed = true;
  return run;
}

describe("program bytes §12: from the verdict back to the pointers", () => {
  test("the verdict through both support rows to the count, each act, its proof and both incoming occurrences", () => {
    const run = runForInspection();
    const plan = runInstance(run, 0).plan;
    // 31 verdicts: one row (x,true) with support contributors [0,1].
    const verdicts = op(run, 31).operation!;
    assert.deepEqual(verdicts.links(), { kind: "project", contributors: [[0, 1]] });
    assert.deepEqual(programInstruction(plan, 31).operands, [{ kind: "instruction", instruction: 30, label: "rows" }]);
    // 30 support: b then a, each from one kept row.
    const support = op(run, 30).operation!;
    assert.deepEqual(support.links(), { kind: "project", contributors: [[0], [1]] });
    // 29 kept: both acts request enough's group 0, which holds enough row 0.
    const kept = op(run, 29).operation!;
    assert.deepEqual(kept.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 0] });
    assert.deepEqual(kept.group(0), [0]);
    // 28 enough keeps counts row 0.
    assert.deepEqual(op(run, 28).operation!.links(), { kind: "where", decisions: [true], kept: [0] });
    // 27 counts: K position 0, group [0,1] of acts, the one reducer total; the result row (x,2).
    const counts = op(run, 27).summary!;
    assert.equal(op(run, 27).operation, null);
    assert.deepEqual([counts.request(0), counts.group(0), counts.reducers()], [0, [0, 1], ["total"]]);
    assert.equal(enc(counts.result), V12.counts(2));
    assert.equal(enc(counts.domain), V12.domain);
    assert.deepEqual(programInstruction(plan, 27).operands, [
      { kind: "instruction", instruction: 26, label: "rows" }, { kind: "instruction", instruction: 25, label: "rows" },
    ]);
    assert.deepEqual(programInstruction(plan, 27).reducers, ["total"]);
    assert.deepEqual(programInstruction(plan, 27).parameters, [0, 1, 2]);
    // 25 acts: both standing rows request over's group 0, which holds pair 0.
    const acts = op(run, 25).operation!;
    assert.deepEqual(acts.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 0] });
    assert.deepEqual(acts.group(0), [0]);
    // 24 standing: d rows b and a find allow groups [0] and [1]; row 2 of allow (n) has no request.
    const standing = op(run, 24).operation!;
    assert.deepEqual(standing.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    assert.deepEqual([standing.group(0), standing.group(1), standing.storage()], [[0], [1], { requests: 2, references: 2, groups: 3, positions: 3 }]);
    assert.equal(enc(standing.rightInput!), V12.allowBAN);
    // 22 d from verified, 21 verified: issued b and a each find their proof row.
    assert.deepEqual(op(run, 22).operation!.links(), { kind: "project", contributors: [[0], [1]] });
    const verified = op(run, 21).operation!;
    assert.deepEqual(verified.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    assert.deepEqual([verified.group(0), verified.group(1)], [[0], [1]]);
    assert.deepEqual(op(run, 20).operation!.links(), { kind: "where", decisions: [true, true], kept: [0, 1] });
    // 18 bodies and 19 proofs: row 0 is b, row 1 is a, each from its own demand (b first by Ref).
    for (const [k, base] of [[18, 6], [19, 8]] as const) {
      const read = op(run, k).read!;
      assert.equal(inspectStrict(read).rows, 2);
      assert.deepEqual(contributorsAt(read, 0), [{ demand: 0, row: 0 }]);
      assert.deepEqual(contributorsAt(read, 1), [{ demand: 1, row: 0 }]);
      const step = op(run, k).step!;
      assert.deepEqual([0, 1].map((dd) => hex(encodeRequest(demandAt(sequenceStep(runSequence(run), step).demands, dd).request))), [QS[base], QS[base + 1]]);
    }
    assert.equal(enc(strictValue(op(run, 18).read!)), clean2(headers([ma, mb])));
    assert.equal(enc(strictValue(op(run, 19).read!)), clean2(proofs([ma, mb])));
    // 17 ids, 16 both: reports b0, a0 find limits b1 and a1 by Ref.
    assert.deepEqual(op(run, 17).operation!.links(), { kind: "project", contributors: [[0], [1]] });
    const both = op(run, 16).operation!;
    assert.deepEqual(both.links(), { kind: "match", mode: "present", decisions: [true, true], kept: [0, 1], groups: [0, 1] });
    assert.deepEqual([both.group(0), both.group(1)], [[0], [1]]);
    // 14 reports keeps hits 2 and 3 (measurement at 0); 15 limits keeps hits 0 and 1 (budget at 1).
    assert.deepEqual(op(run, 14).operation!.links(), { kind: "where", decisions: [false, false, true, true], kept: [2, 3] });
    assert.deepEqual(op(run, 15).operation!.links(), { kind: "where", decisions: [true, true, false, false], kept: [0, 1] });
    // 13 hits: budget at E then measurement at O1, two occurrences each, b before a.
    const hits = op(run, 13).read!;
    assert.deepEqual(range(0, 4).map((r) => contributorsAt(hits, r)), [
      [{ demand: 0, row: 0 }], [{ demand: 0, row: 1 }], [{ demand: 1, row: 0 }], [{ demand: 1, row: 1 }],
    ]);
    // Each act's two incoming occurrences keep their own keys.
    const hitRows = op(run, 13).value;
    assert.equal(setSize(hitRows), 4);
  });

  test("over to both pointers and the policy match", () => {
    const run = runForInspection();
    // 11 over keeps pair 0; 10 pair joins trusted 0 with cap 0 under the constant key true.
    assert.deepEqual(op(run, 11).operation!.links(), { kind: "where", decisions: [true], kept: [0] });
    const pair = op(run, 10).operation!;
    assert.deepEqual(pair.links(), { kind: "join", groups: [0], pairs: [[0, 0]] });
    assert.deepEqual([pair.pairSources(0), pair.group(0)], [[0, 0], [0]]);
    assert.equal(enc(pair.result), enc(op(run, 11).value));
    assert.equal(enc(pair.result), V12.over);
    // 9 cap opens seconds 0 at E's position 0; 8 seconds keeps ep 0.
    const cap = op(run, 9).operation!;
    assert.deepEqual([cap.expansionSource(0), cap.expansionRange(0), cap.opens], [[0, null], [0, 1], "option"]);
    assert.equal(enc(cap.result), V12.cap);
    assert.deepEqual(op(run, 8).operation!.links(), { kind: "where", decisions: [true], kept: [0] });
    // 4 ms opens elapsed 0, Some(1000); 3 elapsed keeps rp 1 (position 1, elapsedMs).
    const ms = op(run, 4).operation!;
    assert.deepEqual([ms.expansionSource(0), ms.expansionRange(0)], [[0, null], [0, 1]]);
    assert.equal(enc(ms.result), V12.ms);
    assert.deepEqual(op(run, 3).operation!.links(), { kind: "where", decisions: [false, true], kept: [1] });
    // 5 trusted: ms 0 finds the policy's verdict group 0 at the call's verdicts port.
    const trusted = op(run, 5).operation!;
    assert.deepEqual(trusted.links(), { kind: "match", mode: "present", decisions: [true], kept: [0], groups: [0] });
    assert.deepEqual(trusted.group(0), [0]);
    assert.deepEqual(programInstruction(runInstance(run, 0).plan, 5).operands, [
      { kind: "instruction", instruction: 4, label: "rows" }, { kind: "instruction", instruction: 1, label: "verdicts" },
    ]);
    assert.equal(enc(runOperand(run, 5, 1)), enc(trusted.rightInput!));
    // The port comes from the child: d of the policy, from w 0, m 0 and v's match of h 0 with p's group.
    const child = runChild(run, 0, 1);
    assert.equal(child, 1);
    assert.deepEqual(op(run, 5, 1).operation!.links(), { kind: "project", contributors: [[0]] });
    assert.deepEqual(op(run, 2, 1).operation!.links(), { kind: "match", mode: "present", decisions: [true], kept: [0], groups: [0] });
  });

  test("the same count of one leads to different acts; the missing alert at two; the different zero at 03", () => {
    const withA = ran(go({ allowed: [ma] }));
    const withB = ran(go({ allowed: [mb] }));
    for (const r of [withA, withB]) {
      assert.equal(enc(op(r, 27).value), V12.counts(1));
      assert.deepEqual(op(r, 27).summary!.group(0), [0]);
    }
    // Follow position 0 of acts back through standing to d: a in one run, b in the other.
    assert.deepEqual(op(withA, 25).operation!.links().kind, "match");
    assert.deepEqual([op(withA, 24).operation!.links(), op(withB, 24).operation!.links()], [
      { kind: "match", mode: "present", decisions: [false, true], kept: [1], groups: [null, 0] },
      { kind: "match", mode: "present", decisions: [true, false], kept: [0], groups: [0, null] },
    ]);
    // At2 with a alone: a passing measurement, a signed act, a count of one, rejected at 28.
    const two = ran(go({ at: 2, allowed: [ma] }));
    assert.deepEqual(out(two), [["verdicts", V12.verdicts(false)], ["support", V12.support([])]]);
    assert.deepEqual(op(two, 11).operation!.links(), { kind: "where", decisions: [true], kept: [0] });
    assert.equal(enc(op(two, 27).value), V12.counts(1));
    assert.deepEqual(op(two, 28).operation!.links(), { kind: "where", decisions: [false], kept: [] });
    // Edition 03: K is not a member, so the policy keeps nothing and 5 misses; 10 keeps no pair.
    const ed3 = ran(go({ edition: 3 }));
    assert.deepEqual(out(ed3), [["verdicts", V12.verdicts(false)], ["support", V12.support([])]]);
    assert.deepEqual(op(ed3, 5).operation!.links(), { kind: "match", mode: "present", decisions: [false], kept: [], groups: [null] });
    const pair = op(ed3, 10).operation!;
    assert.deepEqual([pair.inputSize, pair.rightSize, pair.resultSize], [0, 1, 0]);
    // The right key is still evaluated: the group of true exists, unrequested.
    assert.deepEqual(pair.storage(), { requests: 0, references: 0, groups: 1, positions: 1 });
    assert.deepEqual(op(ed3, 11).operation!.links(), { kind: "where", decisions: [], kept: [] });
    // Both acts pass 24 and miss at 25; the requested zero has an empty group.
    assert.deepEqual(op(ed3, 24).operation!.links().kind === "match" && (op(ed3, 24).operation!.links() as { kept: number[] }).kept, [0, 1]);
    assert.deepEqual(op(ed3, 25).operation!.links(), { kind: "match", mode: "present", decisions: [false, false], kept: [], groups: [null, null] });
    assert.equal(enc(op(ed3, 27).value), V12.counts(0));
    assert.deepEqual([op(ed3, 27).summary!.request(0), op(ed3, 27).summary!.group(0)], [0, []]);
    // Without allow rows the request for x remains, with count 0.
    const none = ran(go({ allowed: [] }));
    assert.equal(enc(op(none, 27).value), V12.counts(0));
    assert.deepEqual(op(none, 27).summary!.group(0), []);
  });
});

function clean2(h: string) {
  return h.replace(/\s+/g, "");
}

// ---------------------------------------------------------------------------------------------
// Changes

describe("program bytes §12: changes, each with the full allow input", () => {
  test("validity at Time(7) through runProgramContext: fresh signed coverage for the ten changed questions, same results", () => {
    const s = storesAt7();
    const log: Call[] = [];
    const run = ran(go({ s, log, clock: 7n }));
    assert.deepEqual(out(run), [["verdicts", V12.verdicts(true)], ["support", V12.support([mb, ma])]]);
    assert.deepEqual(askedOf(run), QS7);
    assert.deepEqual(log, callsOf(QS7, s.evidence));
  });
  test("a history observation offered for a Time(7) question cannot cover it: incomplete at 1/0, nothing later", () => {
    const s = storesAt7();
    const hist = stores();
    // The first Time(7) question at R pins the file's history observation instead.
    const ev = hist.evidence.get(QS[0]!)!;
    s.R.pins.set(QS7[0]!, () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(ev.o)) } }]);
    s.R.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [ev.po] }));
    s.R.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [ev.pz] }));
    const log: Call[] = [];
    const r = go({ s, log, clock: 7n });
    assert.equal(refusal(r), `incomplete ${ins(1, 0)}`);
    assert.ok(log.every((c) => c.arg === QS7[0] || c.kind === "lookup"));
    assert.ok(!log.some((c) => c.arg === QS7[1]));
  });
  test("edition 02 leaves both outputs fixed; at 03 the count is zero", () => {
    assert.deepEqual(out(ran(go({ edition: 2 }))), out(ran(go({ edition: 1 }))));
    assert.deepEqual(out(ran(go({ edition: 3 }))), [["verdicts", V12.verdicts(false)], ["support", V12.support([])]]);
  });
  test("a fresh M revision without b's author proof: both headers remain, only a reaches d, the count is one", () => {
    const answers = [
      { committed: RESPONSES[0]!, delivered: RESPONSES[0]!, candidates: CANDIDATES[0]! },
      { committed: RESPONSES[1]!, delivered: RESPONSES[1]!, candidates: CANDIDATES[1]! },
      { committed: RESPONSES[2]!, delivered: RESPONSES[2]!, candidates: CANDIDATES[2]! },
      { committed: RESPONSES[3]!, delivered: RESPONSES[3]!, candidates: CANDIDATES[3]! },
      { committed: clean2(proofs([])), delivered: clean2(proofs([])), candidates: [] },
      { committed: RESPONSES[5]!, delivered: RESPONSES[5]!, candidates: CANDIDATES[5]! },
    ];
    const fm = freshM(answers);
    for (const at of [1, 2] as const) {
      const s: Stores = { ...stores(), M: fm.store };
      const run = ran(go({ at, s, m: M03 }));
      assert.equal(enc(op(run, 22).value), V12.signed([ma]));
      assert.equal(enc(op(run, 18).value), clean2(headers([mb, ma])));
      assert.equal(enc(op(run, 27).value), V12.counts(1));
      assert.deepEqual(out(run), at === 1
        ? [["verdicts", V12.verdicts(true)], ["support", V12.support([ma])]]
        : [["verdicts", V12.verdicts(false)], ["support", V12.support([])]]);
    }
    assert.equal(Q03.length, 6);
  });
  test("withhold b's proof answer: incomplete at 19, no output, nothing later", () => {
    const s = stores({ withhold: [8] });
    const log: Call[] = [];
    const r = go({ s, log });
    assert.equal(refusal(r), `incomplete ${ins(19)}`);
    assert.deepEqual(log, callsOf(QS, s.evidence));
  });
  test("a committed empty header answer for b at a fresh revision: incomplete at 18 before asking for proofs", () => {
    const answers = [
      { committed: RESPONSES[0]!, delivered: RESPONSES[0]!, candidates: CANDIDATES[0]! },
      { committed: RESPONSES[1]!, delivered: RESPONSES[1]!, candidates: CANDIDATES[1]! },
      { committed: clean2(headers([])), delivered: clean2(headers([])), candidates: [] },
      { committed: RESPONSES[3]!, delivered: RESPONSES[3]!, candidates: CANDIDATES[3]! },
      { committed: RESPONSES[4]!, delivered: RESPONSES[4]!, candidates: CANDIDATES[4]! },
      { committed: RESPONSES[5]!, delivered: RESPONSES[5]!, candidates: CANDIDATES[5]! },
    ];
    const fm = freshM(answers);
    const log: Call[] = [];
    const r = go({ s: { ...stores(), M: fm.store }, log, m: M03 });
    assert.equal(refusal(r), `incomplete ${ins(18)}`);
    assert.ok(!log.some((c) => c.arg === Q03[4] || c.arg === Q03[5]));
  });
  test("withhold the R proof, R pointers, E pointers or an M incoming answer: incomplete at 1/1, 2, 7 or 13, nothing later", () => {
    for (const [entry, site, upTo] of [[1, ins(1, 1), 2], [2, ins(2), 3], [3, ins(7), 4], [4, ins(13), 6], [5, ins(13), 6]] as const) {
      const s = stores({ withhold: [entry] });
      const log: Call[] = [];
      const r = go({ s, log });
      assert.equal(refusal(r), `incomplete ${site}`, `entry ${entry}`);
      assert.deepEqual(log, callsOf(QS, s.evidence, upTo), `entry ${entry}`);
    }
  });
  test("omit allow: invalid-binding at parameters[3] before asking a store", () => {
    const log: Call[] = [];
    const seen: Decision[] = [];
    const r = go({ allowed: null, log, decide: (d) => { seen.push(d); return true; } });
    assert.equal(refusal(r), `invalid-binding ${JSON.stringify([["parameters", 3]])}`);
    assert.deepEqual(log, []);
    assert.deepEqual(seen.map((d) => d.kind), ["execution"]);
    const plain = runProgramSlots(GRAPHS[1](), argsOf(1, null), ["verdicts"], null, tableOf(stores(), log), BIND);
    assert.equal(refusal(plain), `invalid-binding ${JSON.stringify([["parameters", 3]])}`);
    assert.deepEqual(log, []);
  });
  test("each root checks standalone and stops locally at its import only as a plan without a graph", () => {
    for (const root of [AT1, AT2]) {
      const c = checkProgram(unhex(root));
      assert.ok(c.ok);
      assert.equal(hex(programPin(c.plan)), sha(root));
      assert.equal(programInstruction(c.plan, 24).operation, "match");
      assert.equal(programInstruction(c.plan, 27).operation, "summarize");
      assert.deepEqual([programInstruction(c.plan, 4).operation, programInstruction(c.plan, 10).operation], ["expand", "join"]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Bounds on the full run

describe("program bytes §12: the full run fits its totals exactly and stops one short", () => {
  const limited = (o: Partial<Record<keyof typeof PROGRAM_LIMITS, number>>, meter = new ProgramWork(), log: Call[] = []) => runContextWith(
    GRAPHS[1](), argsOf(1, BAN), ["support", "verdicts"], null, tableOf(stores(), log), BIND, [], permit, meter,
    lowered({ ...PROGRAM_LIMITS, ...o }));
  test("315 occurrences, 67 operand rows and 122 new result nodes fit; one fewer of each stops with no run", () => {
    for (const [name, size] of [["occurrences", 315], ["operandRows", 67], ["resultNodes", 122]] as const) {
      const fit = limited({ [name]: size });
      assert.ok(fit.ok, name);
      assert.throws(() => limited({ [name]: size - 1 }), ExecutionLimit, name);
    }
  });
  test("121 result nodes: the count at 27 stops after every read; the meter keeps 25 + 25 + 50", () => {
    const m = new ProgramWork();
    const log: Call[] = [];
    assert.throws(() => limited({ resultNodes: 121 }, m, log), ExecutionLimit);
    assert.equal(m.resultNodes, 100);
    assert.equal(m.expressions.summaries, 0);
    // Stop before E runs on either act. Instructions 27–31 would cost 12 + 4 + 14 + 20 + 10.
    assert.equal(m.expressions.executed, 315 - (12 + 4 + 14 + 20 + 10));
    // Every read precedes 27.
    assert.equal(log.filter((c) => c.kind === "answer").length, 10);
  });
  test("a signed run inside a store callback has its own exact limits on the same meter", () => {
    const meter = new ProgramWork();
    const limits = { occurrences: 315, operandRows: 67, resultNodes: 122 };
    let nested: ProgramRun | undefined;
    const guard = () => {
      // The first M callback follows both expansions and the join. The outer run has 22 nodes left.
      if (meter.resultNodes === 100 && nested === undefined) nested = ran(limited(limits, meter));
    };
    const outer = ran(runContextWith(GRAPHS[1](), argsOf(), ["support", "verdicts"], null,
      tableOf(stores(), [], { guard }), BIND, [], permit, meter, lowered({ ...PROGRAM_LIMITS, ...limits })));
    assert.ok(nested);
    assert.notEqual(outer, nested);
    for (const run of [outer, nested]) {
      assert.equal(enc(op(run, 27).value), V12.counts(2));
      assert.deepEqual(op(run, 27).summary!.group(0), [0, 1]);
    }
    assert.deepEqual([meter.resultNodes, meter.expressions.executed, meter.operandRows], [244, 630, 134]);
  });
  test("99 result nodes: the join at 10 stops before forming its pair and before the read at 13", () => {
    const m = new ProgramWork();
    const log: Call[] = [];
    assert.throws(() => limited({ resultNodes: 99 }, m, log), ExecutionLimit);
    assert.deepEqual([m.resultNodes, m.expressions.pairs], [50, 0]);
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.arg), QS.slice(0, 4));
  });
});

describe("program bytes §12: the count measures verified acts", () => {
  test("At1 with allow b,a,n counts the two verified acts allow names, not the three rows of allow", () => {
    const run = ran(go());
    assert.equal(enc(op(run, 27).value), V12.counts(2));
    assert.equal(setSize(op(run, 25).value), 2);
    assert.equal(setSize(op(run, 24).operation!.rightInput!), 3);
  });
});
