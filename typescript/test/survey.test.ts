// Slice 3.65 (docs/alg2/3-65-census.md), evidence 2: Survey of vectors/alg2/replay.md §55, rebuilt byte
// for byte with both call items and the level table; found followed back through detail, the eligible
// keys, the reports, scan.catalog, the Headers and the component rows to the actual evidence on
// execution and on a calculation; why f is excluded and where it contributes under each restriction;
// arguments, slot modes, decisions, uses, strict flags and the exact callback order; the selection of
// availability alone; empty and nonempty ask against two empty inventories; the disclosure of catalog
// keys to R; and 08. Every expected figure comes from the hand model of ./survey-fixture.ts and §55's
// published digests before the witness runs.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { runCalls, traceBytes, traceDigest, traceEntries } from "../src/calls.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt } from "../src/probe.ts";
import { linkPosition } from "../src/produce.ts";
import { graphProgram, programImport, programInterface, runCall, runInstanceInstruction, runProbe, runShared, runSlot, runStepKind, type ProgramRun } from "../src/program.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields, sharedUse, sharedUseCount } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { calculationContributors, calculationInstruction, calculationProbeUse, calculationRead, calculationReads, calculationUse, calculationUseKind, calculationUses } from "../src/calculation.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { offer, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { BODY, REF, W, pointerHex, pointersOf } from "./inside-fixture.ts";
import { ALL_KEY_T, ALL_KEY, HEADER_T, POINTER_T, REF_KEY_T, refKey, response, row } from "./hand.ts";
import { allBodies, allResp, ar, clean, hex, headerHex, holdAt, qAll, qPtr, responseItem, sha, sized, unhex, CENSUS } from "./census-fixture.ts";
import { READY } from "./ready-fixture.ts";
import {
  DETAIL_L, SCAN_L, SURVEY, SURVEY_FILE, SURVEY_PIN, surveyAnswerHex, surveyBasisOf, surveyCallHex, surveyCandidatesHex, surveyEvaluationOf, surveyInputs,
  surveyInvocationHex, surveyModel, surveyRun, verifySurvey, type SurveyRun,
} from "./survey-fixture.ts";
import type { Decision } from "../src/program.ts";

const EXAMPLE = {
  answer: [686, "a51ebfebf1face5154cd3bcdf80d023cc936b9ca84d29423494b8bffa85dae4d"],
  candidates: [2400, "43a0791d48f22b1ad4a275bb978b1b50d0d4fe6e7cc2111bc7c6ce7c4753d2af"],
  invocation: [124, "f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607"],
  evaluation: [5997, "9ff450768c841cbd1e1bb33ff8ac6c4fc60d939d1987827f60b52a8a1f4ee34d"],
  basis: [5337, "d2be05faec74853c805bb2ff7906c4e909fd178b3b78f564fae9c887fb4627b9"],
  replay: [98, "b7d791929a24d05a146e217a33409b363c36d79a6e229526790517612f99e626"],
} as const;
const CALLS = [[72, "c2a81f0524f7ed632fdd3855ff9ee3534e252c4bb769f3fd57dfd37b43e964ac"], [252, "1e19588300200d92bdf5c26a5e29e0a705566aa8bdaac8e0050634b8b2a75119"]] as const;
const LEVELS = {
  answer: [124, "67b1da46914a66bf1e3af7ac03aa4e9dee3e71b18f36b09802df3dfa5f29ba06", "10b673da42e5e68953d0bafd539a7d2fa76c5a32e79da473eef518963a30b88c"],
  candidates: [128, "869cddd4a0ae113ee7c4c310d3462703aee3d00b6932051d17203b27f5c838ec", "f78f0f1400cb1aba5da2253beddc11b51c4b5caa014db0bec574d88801cb3816"],
  basis: [123, "d2e3f01e39fb8649014beaba797b1d9d06c302a3afa110de0309a55506fdb1d1", "2ac046203c02bc48939cb7a9586c6491b53d106f35a1cba0191b12d0ee05fa88"],
  replay: [124, "f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607", "b7d791929a24d05a146e217a33409b363c36d79a6e229526790517612f99e626"],
} as const;
type Level = keyof typeof LEVELS;
const DETAIL_ONLY_L = {
  answer: [544, "de8e42eb0e50b1a0e426110d840abead85860cb88b125f704a9826485fefe9e9"],
  candidates: [1985, "008e9f5acd9b8b9d03d85ea2bd47e234d69d105187fc5dda6abc7c0d795dd61d"],
  invocation: [131, "b14c29ea7a1d887f545731c73438b380458a6ba445f67b7919157f813594dbc6"],
  evaluation: [3496, "ea9679d5bec7e7092cc9c736c1d41245a5f2d10dd5ab472159535425c93a8c8e"],
  basis: [4049, "551845a870bff9592c42d4a7894d018205f8a8336802dff2d111ff31952e1c6a"],
  replay: [98, "58334aeb407dae2c318e6eb13ab70a86dad55edd3342ec50626f27586439d086"],
} as const;
const DETAIL_ONLY_L_CALLS = [[72, "8ed3084f0fd90ebe81326719a7ef0bb90e9ff39a2f39b997c8f484b0ab16f3f1"], [252, "9ae82ef568d36831c68ce6e8e9422daca4c6f56b85e60feee88098c461b2ba22"]] as const;
const SCAN_ONLY_L_REPLAY = "41e9d97192e1bdc1cab77ef9b82208271d35d0fe1e5c0780b31ddeac8c678f5b";
const USES = "0 6 0 6 1 7 2 8 3 9 4 10 5 11 1 7 2 8 4 10 5 11";

const GRAPH = graphOf(SURVEY, [CENSUS, READY]);
const GRAPH_PLAN = (body: number) => graphProgram(GRAPH, body);
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof surveyRun> }>();
function report(o: SurveyRun = {}) {
  const k = JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
  if (!cache.has(k)) {
    const p = surveyRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const tablesOf = (r: ReturnType<typeof report>) => {
  const shared = runShared(r.run);
  const out: number[] = [];
  for (let u = 0; u < sharedUseCount(shared); u += 1) out.push(linkPosition(r.p.r.links!, sharedUse(shared, u).entry));
  return out;
};
const callItems = (r: ReturnType<typeof report>, o: SurveyRun = {}) => {
  const i = surveyInputs(o);
  const c = runCalls(i.selection(), i.args() as never, i.answers, i.candidates ?? [], "replay", true, null, i.table([]) as never, i.assignments as never,
    (o.restrictions ?? []) as never, () => true);
  assert.ok(c.outcome.ok, refusal(c.outcome));
  const t = c.diagnostic!;
  assert.equal(traceEntries(t), 2);
  return [0, 1].map((k) => {
    assert.equal(hex(traceDigest(t, k)), sha(hex(traceBytes(t, k))));
    return hex(traceBytes(t, k));
  });
};

describe("§55: Survey, its items and both calls", () => {
  test("1,186 octets at the published pin, byte for byte the vector file; the model's uses, entries and found rows", () => {
    assert.deepEqual([unhex(SURVEY).length, sha(SURVEY)], SURVEY_PIN);
    assert.equal(SURVEY, SURVEY_FILE);
    const m = surveyModel();
    assert.equal(m.uses.join(" "), USES);
    assert.equal(m.table.length, 12);
    assert.deepEqual(m.table.flatMap((e, i) => (e.strict ? [] : [i])), [3, 9], "only the pointers questions at f stay probe-only");
    assert.deepEqual(m.detail!.eligible, ["g", "a", "j", "h"]);
    assert.deepEqual(m.detail!.found.map((f) => [f.hit.ref, f.hit.role, f.hit.position, f.copies]),
      [["g", "uses", 0, [[1, 0]]], ["a", "inference", 1, [[2, 0]]], ["a", "uses", 0, [[2, 1]]], ["j", "uses", 0, [[5, 0]]], ["h", "uses", 0, [[6, 0]]]]);
  });

  test("six items at the published sizes, each by hand; both call items by root instruction; the level table", () => {
    const r = report();
    const m = surveyModel();
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), EXAMPLE[k], k);
    assert.equal(r.items.answer, surveyAnswerHex(m));
    assert.equal(r.items.candidates, surveyCandidatesHex(m));
    assert.equal(r.items.invocation, surveyInvocationHex());
    assert.equal(r.items.evaluation, surveyEvaluationOf(r.items.invocation, m));
    assert.equal(r.items.basis, surveyBasisOf(m));
    const calls = callItems(r);
    calls.forEach((c, k) => {
      assert.deepEqual(sized(c), CALLS[k], `call ${k}`);
      assert.equal(c, surveyCallHex(r.items.invocation, k, m));
    });
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual(arrayItems(ev[6]!).map((q) => arrayItems(q)[3]), m.table.map((e) => (e.strict ? "f5" : "f4")));
    for (const level of Object.keys(LEVELS) as Level[]) {
      const invocation = surveyInvocationHex({}, level);
      const e = arrayItems(r.items.evaluation);
      e[3] = "5820" + sha(invocation);
      const claim = claimOf(ar(...e), r.items.basis, invocation);
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], LEVELS[level], level);
      assert.equal(verifySurvey(claim, { level }).r.ok, true, level);
      assert.equal(verifySurvey(claim, { level: level === "replay" ? "answer" : "replay" }).r.ok, false, `${level} under another level`);
    }
  });

  test("offline: verifies with the stores closed; deliveries in first strict order, none for pointers at f", () => {
    const v = verifySurvey(claimOfItems(report().items));
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), [0, 6, 1, 7, 2, 8, 4, 10, 5, 11]);
  });

  test("L's commitment for pointers(f) needs no delivery although f's body arrived for all; removing that body defeats verification of all", () => {
    const claim = claimOfItems(report().items);
    // The recipient's L delivers its all response without f's body: the Header for f lacks its support.
    const L = holdAt("04").L;
    const vary: Vary = (s) => offer(s.L!, qAll(L), stipulated(qAll(L), allResp(L)), allResp(L), allBodies(L).filter((b) => b !== BODY.f));
    assert.equal(verifySurvey(claim, { vary }).r.ok, false);
  });

  test("withholding the all delivery at L: a fresh run is incomplete at instructions[0]/instructions[1] before detail enters", () => {
    const L = holdAt("04").L;
    const vary: Vary = (s) => withhold(s.L!, qAll(L), allResp(L), allBodies(L));
    const p = surveyRun({ vary });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",0],["instructions",1]]');
    const pointers = p.log.filter((x) => (x as { kind: string }).kind !== "lookup" && (x as { arg: string }).arg !== qAll(L) && (x as { arg: string }).arg !== qAll(holdAt("04").R));
    assert.equal(pointers.length, 0, "no pointers question: detail never entered");
    assert.equal(verifySurvey(claimOfItems(report().items), { vary }).r.ok, false);
  });
});

describe("§55: from found back to the stores, and why f is excluded", () => {
  test("on execution: arguments, slot modes, uses, strict flags; found → detail's strict demands → entries; f → R's unavailable report", () => {
    const r = report();
    const run = r.run;
    const shared = runShared(run);
    assert.deepEqual([0, 1, 2, 3].map((t) => runStepKind(run, t)), ["probe", "read", "probe", "read"]);
    assert.equal(tablesOf(r).join(" "), USES);
    // Detail's argument is scan's catalog: the five Refs in Ref order.
    const detail = runCall(run, 0, 1);
    assert.ok(detail.executed);
    const scan = runCall(run, 0, 0);
    assert.ok(scan.executed);
    // Slot modes and effective columns: scan's batch slot and detail's indexed slot both see L,R, each
    // under its own declaration (Census's u is batch, Ready's u indexed), mapped from the root's batch u.
    for (const instance of [scan.child, detail.child]) {
      const slot = runSlot(run, instance, 0);
      assert.deepEqual([slot.components, slot.mapping?.callerName, slot.rootName], [[0, 1], "u", "u"]);
    }
    assert.deepEqual([programInterface(GRAPH_PLAN(0)).slots, programImport(GRAPH_PLAN(0), 0).slots, programImport(GRAPH_PLAN(0), 1).slots],
      [[{ name: "u", mode: "batch" }], [{ name: "u", mode: "batch" }], [{ name: "u", mode: "indexed" }]]);
    assert.deepEqual([1, 2].map((b) => programInterface(GRAPH_PLAN(b)).slots[0]!.mode).sort(), ["batch", "indexed"]);
    // found row by row: detail's fetch contributors, entries and the authored positions.
    const fetch = runInstanceInstruction(run, detail.child, 3);
    assert.ok(fetch.executed && fetch.read !== null);
    const want = [["g", 1, 0, 7], ["a", 2, 0, 2], ["a", 2, 1, 2], ["j", 5, 0, 10], ["h", 6, 0, 5]] as const;
    want.forEach(([t, demand, rowN, table], i) => {
      const [c] = contributorsAt(fetch.read!, i);
      assert.deepEqual(c, { demand, row: rowN }, `found ${i}`);
      const e = sharedEntry(shared, 3, "read", demand);
      assert.equal(linkPosition(r.p.r.links!, e), table);
      const f = sharedEntryFields(shared, e);
      assert.ok(f.demand.mode === "strict");
      assert.equal(hex(rowEvidence(f.demand.response, rowN).ref), REF[t]);
    });
    // a's inference at authored position 1 precedes its uses at 0, which cites f.
    const e2 = sharedEntryFields(shared, sharedEntry(shared, 3, "read", 2));
    assert.ok(e2.demand.mode === "strict");
    assert.deepEqual([0, 1].map((x) => rowEvidence(e2.demand.mode === "strict" ? e2.demand.response : (null as never), x).position), [1, 0]);
    // f's exclusion: ok's match keeps g,a,j,h; f's group in bad is the report of R at f, unavailable.
    const ok = runInstanceInstruction(run, detail.child, 2);
    assert.ok(ok.executed && ok.operation !== null);
    const ml = ok.operation.links();
    assert.ok(ml.kind === "match");
    assert.deepEqual(ml.decisions, [true, true, false, true, true]);
    const pr = runProbe(run, 2);
    const unav = [...Array(inspectReports(pr.reports).rows).keys()].filter((u) =>
      inspectCoverage(demandAt(pr.demands, reportAt(pr.reports, u).demand).coverage).disposition === "unavailable");
    assert.equal(unav.length, 1);
    const l = reportAt(pr.reports, unav[0]!);
    assert.deepEqual([l.key, l.component, l.demand], [2, 1, 5], "key f (third in Ref order), component R, probe demand 5");
    assert.equal(linkPosition(r.p.r.links!, sharedEntry(shared, 2, "probe", 5)), 9);
    // L's commitment at f stays a commitment: entry 3 is probe-only.
    assert.equal(sharedEntryFields(shared, sharedEntry(shared, 2, "probe", 4)).demand.mode, "probe");
    // scan.catalog → headers → each Header's component row and the all entry behind it.
    const refs = runInstanceInstruction(run, scan.child, 2);
    const scanFetch = runInstanceInstruction(run, scan.child, 1);
    assert.ok(refs.executed && refs.operation !== null && scanFetch.executed && scanFetch.read !== null);
    const pl = refs.operation.links();
    assert.ok(pl.kind === "project");
    const back = pl.contributors.map(([h]) => {
      const [c] = contributorsAt(scanFetch.read!, h!);
      return linkPosition(r.p.r.links!, sharedEntry(shared, 1, "read", c!.demand));
    });
    assert.deepEqual(back, [6, 0, 0, 6, 0], "g at R, a and f and h at L, j at R");
  });

  test("on a calculation: 22 uses at the same table positions; found's contributors and both reads", () => {
    const r = report();
    const calc = calculated(r.items.basis, GRAPH);
    assert.equal(calculationUses(calc), 22);
    const tables: number[] = [];
    for (let u = 0; u < 22; u += 1) tables.push(calculationUseKind(calc, u) === "probe" ? calculationProbeUse(calc, u).entry : calculationUse(calc, u).entry);
    assert.equal(tables.join(" "), USES);
    assert.equal(calculationReads(calc), 2);
    const detail = calculationRead(calc, 1);
    assert.equal(detail.rows, 5);
    const pairs = [0, 1, 2, 3, 4].map((row) => {
      const [c] = calculationContributors(calc, 1, row);
      return [c!.use - detail.first, c!.row];
    });
    assert.deepEqual(pairs, [[1, 0], [2, 0], [2, 1], [5, 0], [6, 0]]);
    // Entry 3 (L pointers f) is a commitment both on execution and on calculation.
    assert.equal(calculationProbeUse(calc, 8).form, "commitment");
    assert.equal(calculationProbeUse(calc, 9).form, "unavailable");
    const scanArg = calculationInstruction(calc, 0, 1);
    assert.ok(scanArg.executed && scanArg.operation === "call");
  });

  test("the exact callback order: pins then answers per step for new entries; never an answer for pointers at f", () => {
    const r = report();
    const L = holdAt("04").L;
    const R = holdAt("04").R;
    const name = (q: string) => {
      for (const [comp, h] of [["L", L], ["R", R]] as const) {
        if (q === qAll(h)) return `${comp}·all`;
        for (const t of ["g", "a", "f", "j", "h"] as const) if (q === qPtr(h, t)) return `${comp}·${t}`;
      }
      return q.slice(0, 8);
    };
    const log = r.p.log.map((x) => `${(x as { kind: string }).kind} ${name((x as { arg: string }).arg)}`).filter((s) => !s.startsWith("lookup"));
    assert.deepEqual(log, [
      "pins L·all", "pins R·all", "answer L·all", "answer R·all",
      "pins L·g", "pins R·g", "pins L·a", "pins R·a", "pins L·f", "pins R·f", "pins L·j", "pins R·j", "pins L·h", "pins R·h",
      "answer L·g", "answer R·g", "answer L·a", "answer R·a", "answer L·j", "answer R·j", "answer L·h", "answer R·h",
    ]);
  });

  test("decisions: execution with batch true, both slots, the probe and read in each call, two argument decisions", () => {
    const r = report();
    const seen = r.p.seen.map((d) => `${d.kind} ${JSON.stringify(d.path)}${"ordinal" in d ? " " + d.ordinal : ""}${"columns" in d ? " " + JSON.stringify(d.columns) : ""}`);
    assert.deepEqual(seen, [
      "execution []", "slot [] 0 [0,1]",
      "argument [] 0", "slot [0] 0 [0,1]", "probe [0] 0 [0,1]", "key [0] 1 [0,1]",
      "argument [] 1", "slot [1] 0 [0,1]", "probe [1] 0 [0,1]", "key [1] 3 [0,1]",
    ]);
    const e = r.p.seen[0]!;
    assert.ok(e.kind === "execution" && e.batch === true);
  });
});

describe("§55: selections, empty inventories and disclosure", () => {
  test("availability alone, no candidates: detail stays idle; scan still needs both strict deliveries", () => {
    const o: SurveyRun = { answers: ["availability"], candidates: [] };
    const r = report(o);
    assert.ok(!runCall(r.run, 0, 1).executed);
    assert.deepEqual(surveyModel(o).uses, [0, 1, 0, 1]);
    assert.deepEqual([0, 1].map((i) => basisRequest(basisItemOf(r.items.basis), i).response.form), ["rows", "rows"]);
    const v = verifySurvey(claimOfItems(r.items), o);
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), [0, 1]);
  });

  test("ask empty: no request at all; a nonempty ask against two empty inventories: four uses of scan and none of detail", () => {
    const none = report({ singleton: false });
    assert.equal(none.p.log.length, 0);
    const empty = report({ rev: "0a" });
    const m = surveyModel({ rev: "0a" });
    assert.deepEqual(m.uses, [0, 1, 0, 1]);
    assert.equal(tablesOf(empty).join(" "), "0 1 0 1");
    assert.equal(empty.items.answer, surveyAnswerHex(m, { rev: "0a" }));
    assert.equal(verifySurvey(claimOfItems(empty.items), { rev: "0a" }).r.ok, true);
  });

  const denyR = (kinds: readonly string[]) => (d: Decision) =>
    !(kinds.includes(d.kind) && JSON.stringify(d.path) === "[1]" && "columns" in d && d.columns.includes(1));
  test("denying detail's keys to R: both denials refuse at instructions[1]/instructions[0], only the read at instructions[1]/instructions[3]; no questions", () => {
    const both = surveyRun({ decide: denyR(["probe", "key"]) });
    assert.equal(refusal(both.r.outcome), 'invalid-binding [["instructions",1],["instructions",0]]');
    assert.equal(both.log.length, 0);
    const read = surveyRun({ decide: denyR(["key"]) });
    assert.equal(refusal(read.r.outcome), 'invalid-binding [["instructions",1],["instructions",3]]');
    assert.equal(read.log.length, 0);
  });

  test("with detail restricted to L both decisions pass; restricting scan alone still leaves R in detail's slot", () => {
    assert.equal(refusal(surveyRun({ restrictions: [DETAIL_L], decide: denyR(["probe", "key"]) }).r.outcome), "ok");
    assert.equal(refusal(surveyRun({ restrictions: [SCAN_L], decide: denyR(["probe", "key"]) }).r.outcome), 'invalid-binding [["instructions",1],["instructions",0]]');
  });
});

describe("§55: narrow one child at a time", () => {
  test("detail restricted to L: the published items and calls; found a,a,f,h; all seven entries strict; f's finding contributes", () => {
    const o: SurveyRun = { restrictions: [DETAIL_L] };
    const r = report(o);
    const m = surveyModel(o);
    for (const k of Object.keys(DETAIL_ONLY_L) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), DETAIL_ONLY_L[k], k);
    assert.equal(r.items.answer, surveyAnswerHex(m, o));
    assert.equal(r.items.candidates, surveyCandidatesHex(m, o));
    assert.equal(r.items.invocation, surveyInvocationHex(o));
    assert.equal(r.items.evaluation, surveyEvaluationOf(r.items.invocation, m, o));
    assert.equal(r.items.basis, surveyBasisOf(m, o));
    callItems(r, o).forEach((c, k) => {
      assert.deepEqual(sized(c), DETAIL_ONLY_L_CALLS[k], `call ${k}`);
      assert.equal(c, surveyCallHex(r.items.invocation, k, m, o));
    });
    assert.equal(tablesOf(r).join(" "), "0 6 0 6 1 2 3 4 5 1 2 3 4 5");
    assert.ok(m.table.every((e) => e.strict) && m.table.length === 7);
    assert.deepEqual(m.detail!.found.map((f) => [f.hit.ref, f.copies]), [["a", [[1, 0]]], ["a", [[1, 1]]], ["f", [[2, 0]]], ["h", [[4, 0]]]]);
    // f's finding: detail's strict demand 2, row 0, at entry 3 (L pointers f), authored position 0.
    const detail = runCall(r.run, 0, 1);
    assert.ok(detail.executed);
    assert.deepEqual(runSlot(r.run, detail.child, 0).components, [0]);
    const fetch = runInstanceInstruction(r.run, detail.child, 3);
    assert.ok(fetch.executed && fetch.read !== null);
    assert.deepEqual(contributorsAt(fetch.read, 2), [{ demand: 2, row: 0 }]);
    const shared = runShared(r.run);
    const e = sharedEntry(shared, 3, "read", 2);
    assert.equal(linkPosition(r.p.r.links!, e), 3);
    const f = sharedEntryFields(shared, e);
    assert.ok(f.demand.mode === "strict");
    assert.deepEqual([hex(rowEvidence(f.demand.response, 0).ref), rowEvidence(f.demand.response, 0).position], [REF.f, 0]);
    // No request for pointers goes to R; L reports complete for g and j and delivers typed empty sets.
    assert.ok(!r.p.log.some((x) => ["g", "a", "f", "j", "h"].some((t) => (x as { arg: string }).arg === qPtr(holdAt("04").R, t as never))));
    assert.equal(verifySurvey(claimOfItems(r.items), o).r.ok, true);
    assert.notEqual(r.items.invocation, report().items.invocation, "the root changes");
  });

  test("scan restricted to L: wanted a,f,h; detail still asks both stores and skips f; found a,a,h; the published Replay", () => {
    const o: SurveyRun = { restrictions: [SCAN_L] };
    const r = report(o);
    const m = surveyModel(o);
    assert.equal(sha(r.items.replay), SCAN_ONLY_L_REPLAY);
    assert.deepEqual(m.scan.catalog.map((c) => c.t), ["a", "f", "h"]);
    assert.deepEqual(m.detail!.eligible, ["a", "h"]);
    assert.equal(tablesOf(r).join(" "), "0 0 1 4 2 5 3 6 1 4 3 6");
    assert.deepEqual(m.detail!.found.map((f) => f.hit.ref), ["a", "a", "h"]);
    assert.equal(r.items.basis, surveyBasisOf(m, o));
    assert.equal(r.items.evaluation, surveyEvaluationOf(r.items.invocation, m, o));
    assert.equal(verifySurvey(claimOfItems(r.items), o).r.ok, true);
  });
});

describe("§55: an implied pointer omitted under consistent new coverage", () => {
  test("L's pointers for a keep one of a's two pointers under a matching commitment: incomplete at detail's fetch, with or without restriction", () => {
    const L = holdAt("04").L;
    const kept = pointersOf(W, L, "a").slice(0, 1);
    const short = clean(response(REF_KEY_T, POINTER_T, kept.map((p) => row(refKey(W.ref.a!), pointerHex(W, p)))));
    const vary: Vary = (s) => offer(s.L!, qPtr(L, "a"), stipulated(qPtr(L, "a"), short, "02"), short, [BODY.a!]);
    for (const restrictions of [[], [DETAIL_L]]) {
      assert.equal(refusal(surveyRun({ vary, restrictions }).r.outcome), 'incomplete [["instructions",1],["instructions",3]]', JSON.stringify(restrictions));
    }
    // The original claims fail verification against the shortened store.
    assert.equal(verifySurvey(claimOfItems(report().items), { vary }).r.ok, false);
  });

  test("a Header's body exposes missing pointers: L answers pointers(a) with a typed miss under a matching commitment; incomplete at detail's fetch", () => {
    // No pointers response supplies a's body here; only scan's strict all at L delivered it, earlier
    // and in another call. That body implies a's two pointers in L's scope.
    const L = holdAt("04").L;
    const miss = clean(response(REF_KEY_T, POINTER_T, []));
    const vary: Vary = (s) => offer(s.L!, qPtr(L, "a"), stipulated(qPtr(L, "a"), miss, "02"), miss, []);
    for (const restrictions of [[], [DETAIL_L]]) {
      assert.equal(refusal(surveyRun({ vary, restrictions }).r.outcome), 'incomplete [["instructions",1],["instructions",3]]', JSON.stringify(restrictions));
    }
    // Scan alone (availability selected) never asks pointers and passes.
    assert.equal(refusal(surveyRun({ vary, answers: ["availability"], candidates: [] }).r.outcome), "ok");
  });
});

describe("§55: R also holds a (08)", () => {
  test("the same catalog and call identities; 24 uses, twelve strict entries and six distinct pointers", () => {
    const r = report({ rev: "08" });
    const m = surveyModel({ rev: "08" });
    assert.equal(m.uses.length, 24);
    assert.equal(tablesOf(r).length, 24);
    assert.equal(m.table.filter((e) => e.strict).length, 12);
    assert.equal(m.detail!.found.length, 6);
    assert.ok(m.detail!.found.some((f) => f.hit.ref === "f"), "detail now includes f");
    assert.deepEqual(m.detail!.found.find((f) => f.hit.ref === "a" && f.hit.position === 0)!.copies.length, 2, "both stores contribute a's pointers");
    const base = report();
    assert.deepEqual(callItems(r, { rev: "08" }), callItems(base), "both call identities unchanged");
    assert.equal(r.items.basis, surveyBasisOf(m, { rev: "08" }));
  });

  // R's all response at 08 without a's Header, under the original commitment or a matching new one.
  const R8 = holdAt("08").R;
  const omitted = clean(response(ALL_KEY_T, HEADER_T, (["g", "j"] as const).map((t) => row(ALL_KEY, headerHex(t)))));
  test("the edited Basis passes calculation and fails verification against the signed commitments", () => {
    const m = surveyModel({ rev: "08" });
    const items = m.table.map(responseItem);
    const at = m.table.findIndex((e) => e.comp === "R" && e.index === "all");
    assert.equal(at, 6);
    const edited = { ...m.table[at]!, resp: omitted };
    items[at] = responseItem(edited);
    // Results unchanged: the catalog still has a from L, so detail is called with the same keys.
    const basis = surveyBasisOf(m, { rev: "08" }, items);
    assert.equal(stage(basis, GRAPH), "pass", "implied rows are left to verification");
    const x = report({ rev: "08" }).items;
    const claim = claimOf(x.evaluation, basis, x.invocation);
    assert.equal(verifySurvey(claim, { rev: "08" }).r.ok, false);
  });

  test("a fresh run with that omission under a matching new commitment is incomplete at instructions[1]/instructions[3]", () => {
    const vary: Vary = (s) => offer(s.R!, qAll(R8), stipulated(qAll(R8), omitted, "02"), omitted, [BODY.g!, BODY.j!]);
    const p = surveyRun({ rev: "08", vary });
    assert.equal(refusal(p.r.outcome), 'incomplete [["instructions",1],["instructions",3]]');
  });
});

import { basisItem as basisItemOf } from "./question-fixture.ts";
