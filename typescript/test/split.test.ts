// Slice 3.64 (docs/alg2/3-64-ready.md), evidence 2: Split of vectors/alg2/replay.md §53, rebuilt byte for
// byte with both call items; from local's finding and wide's exclusion through every hop of §53 on
// execution and on a calculation of the transported Basis; the first strict delivery order 0,2,1;
// both edits of the full Basis and Evaluation; the smaller selection; the withheld delivery at f;
// and the two strict-flag flips of Ready's claim. Every expected figure comes from the hand model of
// ./ready-fixture.ts and §53's published digests before the witness runs; every edited claim gets
// fresh addresses.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { runCalls, traceBytes, traceDigest, traceEntries } from "../src/calls.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt } from "../src/probe.ts";
import { linkPosition } from "../src/produce.ts";
import { runInstanceInstruction, runProbe, runShared, runStepKind, type ProgramRun } from "../src/program.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields, sharedUse, sharedUseCount, sharedUses } from "../src/shared.ts";
import { contributorsAt, inspectStrict } from "../src/strict.ts";
import { calculationContributors, calculationProbe, calculationProbeUse, calculationRead, calculationReads, calculationUse, calculationUseKind, calculationUses } from "../src/calculation.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { basisItem, claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { withhold, type Vary } from "./rows-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { BODY, REF } from "./inside-fixture.ts";
import {
  ar, clean, hex, holdAt, LEFT_ONLY, pointersResp, qPtr, READY, readyModel, readyRun, handReplay, responseItem, sha, sized, SPLIT, SPLIT_FILE,
  SPLIT_PIN, splitAnswerHex, splitBasisOf, splitCallHex, splitCandidatesHex, splitEvaluationOf, splitInputs, splitInvocationHex, splitModel,
  splitRun, unhex, verifyReady, verifySplit, type SplitRun,
} from "./ready-fixture.ts";

const EXAMPLE = {
  answer: [721, "7bb6fa18d5ddab369d820cd62a4bb1e1539234b55162a0f2d7b411bf2be59ba2"],
  candidates: [1400, "52e8c8095016e472343e29d21c561bd26975baeb2a67991a42ecc8dbab2c364a"],
  invocation: [206, "0c83a3ccffbde04ba36671c6d713c09832d1dfc618ccaf956c29a92e3e7639bc"],
  evaluation: [2086, "0116d6cc3074bede23877ef1d7f8561164f50430e5407d27009dfa8a24be95c9"],
  basis: [2450, "efd731aaca3fdfccfd9da28fcc47a141ec534c377ed36f35862ea1ac595d7f70"],
  replay: [98, "17d0e9f13f99845705f433b41ff6c57fedab4957b1455e20c755b1252dd79b30"],
} as const;
const CALLS = [
  [147, "bb45ea7a1fb2a737a31a19a1ab2e9b0c91306f92f0abb5c470e8ed790f0ffd54"],
  [147, "d0336323790ca6cf4117aab894e6428cce19bffcedf3128497dc463ffa662753"],
] as const;
const USES = [0, 2, 1, 3, 0, 2, 0, 1, 0, 1];
const WIDE_ALONE: SplitRun = { selected: ["wide"], designated: ["wideReports", "wideKeys"] };

const GRAPH = graphOf(SPLIT, [READY]);
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof splitRun> }>();
function report(o: SplitRun = {}) {
  const k = JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary) });
  if (!cache.has(k)) {
    const p = splitRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}

describe("§53: Split, its items and both calls", () => {
  test("914 octets at the published pin, byte for byte the vector file; the model's ten uses and deliveries", () => {
    assert.deepEqual([unhex(SPLIT).length, sha(SPLIT)], SPLIT_PIN);
    assert.equal(SPLIT, SPLIT_FILE);
    const m = splitModel();
    assert.deepEqual(m.uses, USES);
    assert.deepEqual(m.deliveries, [0, 2, 1]);
    assert.deepEqual(m.table.map((e) => [e.comp, e.key, e.strict, e.unavailable]),
      [["L", "a", true, false], ["L", "f", true, false], ["R", "a", true, false], ["R", "f", false, true]], "only entry 3 stays probe-only");
    // local: a's inference, a's uses, then f's finding; row 2 from left's strict demand 1, row 0.
    assert.deepEqual(m.left.found.map((f) => [f.hit.ref, f.hit.role, f.hit.position, f.copies]),
      [["a", "inference", 1, [[0, 0]]], ["a", "uses", 0, [[0, 1]]], ["f", "finding", 0, [[1, 0]]]]);
    assert.deepEqual(m.left.ok, ["a", "f"], "no unavailable report excludes f in left");
    // §53's work: ten uses, 930 q octets and 450 key octets.
    assert.equal(m.uses.length * unhex(qPtr(holdAt("04").L, "a")).length, 930);
  });

  test("six items at the published sizes, each by hand; both call items by root instruction", () => {
    const r = report();
    const m = splitModel();
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), EXAMPLE[k], k);
    assert.equal(r.items.answer, splitAnswerHex(m));
    assert.equal(r.items.candidates, splitCandidatesHex(m));
    assert.equal(r.items.invocation, splitInvocationHex());
    assert.equal(r.items.evaluation, splitEvaluationOf(r.items.invocation, m));
    assert.equal(r.items.basis, splitBasisOf(m));
    assert.equal(r.items.replay, handReplay(r.items.evaluation, r.items.basis));
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual(arrayItems(ev[6]!).map((q) => arrayItems(q)[3]), ["f5", "f5", "f5", "f4"]);
    assert.equal(arrayItems(ev[7]!).length, 8, "four observations, eight authentications");
    assert.deepEqual([0, 1, 2, 3].map((i) => basisRequest(basisItem(r.items.basis), i).response.form), ["rows", "rows", "rows", "unavailable"]);
    const o = splitInputs();
    const c = runCalls(o.selection(), o.args() as never, o.answers, o.candidates ?? [], "replay", false, null, o.table([]) as never, o.assignments as never,
      [LEFT_ONLY] as never, () => true);
    assert.ok(c.outcome.ok, refusal(c.outcome));
    const t = c.diagnostic!;
    assert.equal(traceEntries(t), 2);
    for (let i = 0; i < 2; i += 1) {
      const item = splitCallHex(r.items.invocation, i);
      assert.deepEqual(sized(item), CALLS[i], `call ${i}`);
      assert.equal(hex(traceBytes(t, i)), item);
      assert.equal(hex(traceDigest(t, i)), sha(item));
    }
  });

  test("offline: verifies with the stores closed; three deliveries, the empty one included, in first strict order 0,2,1", () => {
    const r = report();
    const v = verifySplit(claimOfItems(r.items));
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), [0, 2, 1]);
  });
});

describe("§53: from local's finding and wide's exclusion back to the stores", () => {
  test("on execution: ten uses reach 0 2 1 3 0 2 0 1 0 1; local row 2 → left's strict demand 1 → entry 1 → f's finding", () => {
    const r = report();
    const run = r.run;
    const links = r.p.r.links!;
    const shared = runShared(run);
    // Steps: both's probe and fetch, then left's probe and fetch.
    assert.deepEqual([0, 1, 2, 3].map((t) => runStepKind(run, t)), ["probe", "read", "probe", "read"]);
    const tables: number[] = [];
    for (let u = 0; u < sharedUseCount(shared); u += 1) tables.push(linkPosition(links, sharedUse(shared, u).entry));
    assert.deepEqual(tables, USES);
    // The call instances: both is instance 1, left instance 2.
    const leftFetch = runInstanceInstruction(run, 2, 3);
    assert.ok(leftFetch.executed && leftFetch.read !== null && leftFetch.step === 3);
    const local = inspectStrict(leftFetch.read);
    assert.equal(local.rows, 3);
    assert.deepEqual(contributorsAt(leftFetch.read, 2), [{ demand: 1, row: 0 }]);
    const e = sharedEntry(shared, 3, "read", 1);
    assert.equal(linkPosition(links, e), 1, "entry 1: L·f");
    const fields = sharedEntryFields(shared, e);
    assert.equal(fields.name, "L");
    assert.ok(fields.demand.mode === "strict", "entry 1 now retains the typed set");
    const ev = rowEvidence(fields.demand.response, 0);
    assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [REF.f, hex(BODY.f!), 0], "the finding at authored position 0");
    // Its uses: both's probe at demand 2 (a report, no row link), left's probe at demand 1, left's fetch at demand 1.
    assert.deepEqual(sharedUses(shared, e), [{ step: 0, kind: "probe", demand: 2 }, { step: 2, kind: "probe", demand: 1 }, { step: 3, kind: "read", demand: 1 }]);
    // The earlier probe in both has no such contributor: its reports are records with no rows.
    const bothProbe = runProbe(run, 0);
    assert.equal(demandAt(bothProbe.demands, 2).mode, "probe");
    // Left's second probe uses L's report at a after delivery: the same commitment as before.
    const leftProbe = runProbe(run, 2);
    const atA = inspectCoverage(demandAt(leftProbe.demands, 0).coverage);
    assert.equal(hex(atA.digest!), sha(pointersResp(holdAt("04").L, "a")));
    assert.equal(demandAt(leftProbe.demands, 0).mode, "probe", "the report stays a report after delivery");
    const atF = inspectCoverage(demandAt(leftProbe.demands, 1).coverage);
    assert.equal(hex(atF.digest!), hex(inspectCoverage(demandAt(bothProbe.demands, 2).coverage).digest!), "the same commitment for f");
    assert.deepEqual(inspectReports(leftProbe.reports).rows, 2);
    assert.ok([0, 1].every((u) => reportAt(leftProbe.reports, u).component === 0));
    // Wide's exclusion of f: both's ok kept a and excluded f through bad row 0 = report 3 = R's null at f.
    const ok = runInstanceInstruction(run, 1, 2);
    assert.ok(ok.executed && ok.operation !== null);
    const ml = ok.operation.links();
    assert.ok(ml.kind === "match");
    assert.deepEqual([ml.decisions, ml.kept], [[true, false], [0]]);
    const link = reportAt(bothProbe.reports, 3);
    assert.deepEqual([link.key, link.component, link.demand], [1, 1, 3]);
    const e3 = sharedEntry(shared, 0, "probe", 3);
    assert.equal(linkPosition(links, e3), 3);
    assert.equal(sharedEntryFields(shared, e3).demand.mode, "probe", "only entry 3 remains probe-only");
  });

  test("on a calculation: the same ten uses and table positions; local row 2 from left's read use 1; the forms behind both probes", () => {
    const r = report();
    const calc = calculated(r.items.basis, GRAPH);
    assert.equal(calculationUses(calc), 10);
    const tables: number[] = [];
    for (let u = 0; u < 10; u += 1) tables.push(calculationUseKind(calc, u) === "probe" ? calculationProbeUse(calc, u).entry : calculationUse(calc, u).entry);
    assert.deepEqual(tables, USES);
    assert.equal(calculationReads(calc), 2);
    const left = calculationRead(calc, 1);
    assert.equal(left.rows, 3);
    const [c] = calculationContributors(calc, 1, 2);
    assert.deepEqual([c!.use - left.first, c!.row], [1, 0]);
    assert.equal(calculationUse(calc, c!.use).entry, 1);
    // Both probes see entry 1 as a pair: the form gives complete, never the rows.
    assert.deepEqual([calculationProbeUse(calc, 2).form, calculationProbeUse(calc, 7).form], ["rows", "rows"]);
    assert.equal(calculationProbe(calc, 1).reports, 2);
  });
});

describe("§53: edits, selections and withholding", () => {
  test("restore just entry 1 to its digest: both probes can use it; calculation fails at the second fetch; its strict flag false fails verification", () => {
    const r = report();
    const m = splitModel();
    const items = m.table.map(responseItem);
    items[1] = "5820" + sha(m.table[1]!.resp);
    assert.equal(stage(splitBasisOf(m, {}, items), GRAPH), "fail");
    // Flip just entry 1's Evaluation strict flag to false.
    const ev = arrayItems(r.items.evaluation);
    const qs = arrayItems(ev[6]!);
    const q1 = arrayItems(qs[1]!);
    q1[3] = "f4";
    qs[1] = ar(...q1);
    ev[6] = ar(...qs);
    const flipped = claimOf(ar(...ev), r.items.basis, r.items.invocation);
    assert.equal(verifySplit(flipped).r.ok, false);
  });

  test("wide alone with wideReports and wideKeys: left idle, entry 1 back to a digest; its own claim; the full claim still needs both calls", () => {
    const small = report(WIDE_ALONE);
    const m = splitModel(WIDE_ALONE);
    assert.equal(m.leftRan, false);
    assert.equal(small.items.invocation, splitInvocationHex(WIDE_ALONE));
    assert.equal(small.items.evaluation, splitEvaluationOf(small.items.invocation, m));
    // 14 §1 (Basis §3): a Basis keeps the changed bindings at demanded calls only; the root keeps the restriction.
    assert.equal(small.items.basis, splitBasisOf(m, WIDE_ALONE, undefined, []));
    assert.deepEqual([0, 1, 2, 3].map((i) => basisRequest(basisItem(small.items.basis), i).response.form), ["rows", "commitment", "rows", "unavailable"]);
    const full = report();
    assert.notEqual(small.items.invocation, full.items.invocation);
    assert.notEqual(small.items.replay, full.items.replay);
    assert.equal(verifySplit(claimOfItems(small.items), WIDE_ALONE).r.ok, true);
    assert.equal(verifySplit(claimOfItems(full.items), WIDE_ALONE).r.ok, false, "the smaller selection cannot verify the full claim");
    assert.deepEqual(answersOf(verifySplit(claimOfItems(small.items), WIDE_ALONE).log), [0, 2]);
  });

  test("withhold L's delivery at f: the first call succeeds, the second stops at instructions[1], instructions[3]; only the smaller claim verifies", () => {
    const vary: Vary = (s) => withhold(s.L!, qPtr(holdAt("04").L, "f"), pointersResp(holdAt("04").L, "f"), [BODY.f!]);
    const p = splitRun({ vary });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",1],["instructions",3]]');
    assert.equal(verifySplit(claimOfItems(report().items), { vary }).r.ok, false);
    assert.equal(verifySplit(claimOfItems(report(WIDE_ALONE).items), { ...WIDE_ALONE, vary }).r.ok, true);
  });

  test("Ready's strict flag at entry 2 flipped to false: no answer even for entry 0; at entry 1 to true: deliveries 0,2 and failure", () => {
    const ready = readyRun();
    assert.ok(ready.r.outcome.ok);
    const items = itemsOf(ready);
    const flip = (position: number, flag: string) => {
      const ev = arrayItems(items.evaluation);
      const qs = arrayItems(ev[6]!);
      const q = arrayItems(qs[position]!);
      q[3] = flag;
      qs[position] = ar(...q);
      ev[6] = ar(...qs);
      return claimOf(ar(...ev), items.basis, items.invocation);
    };
    const off = verifyReady(flip(2, "f4"));
    assert.equal(off.r.ok, false);
    assert.deepEqual(answersOf(off.log), [], "the whole group is checked before entry 0's delivery");
    const on = verifyReady(flip(1, "f5"));
    assert.equal(on.r.ok, false);
    assert.deepEqual(answersOf(on.log), [0, 2], "only first strict positions are requested");
    // The surplus true is refused before any item is assembled, not only by the final comparison.
    assert.deepEqual([on.meter.assemblies, on.meter.flagChecks], [0, 2]);
    assert.equal(off.meter.gates, 2, "both first strict uses of the group are checked; the second fails");
    assert.equal(readyModel().table[1]!.strict, false);
    void clean;
  });
});
