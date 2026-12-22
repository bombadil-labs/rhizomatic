// Slice 3.64 (docs/alg2/3-64-ready.md), evidence 1: Ready of vectors/alg2/replay.md §52 on the bodies and
// stores of discovery §9, rebuilt byte for byte; the six items by hand; Positions from actual links
// both ways on execution and on a calculation of the transported Basis; offline verification with the
// original routes closed; the four levels, each only under its own invocation; every selection,
// substitution and withholding of §52; and the 64-run grid with its seven columns. Every expected
// figure is derived before the witness runs: the program by the hand encoders of ./ready-fixture.ts,
// every report, exclusion, strict demand, table position and found row by its hand model, the items
// by hand, and the columns and digests from §52's published values.
//
// L reports that it can answer for f, and R that it cannot. The reader skips f because R's report is
// unavailable; it asks only about a. L's commitment for f does not tell how many pointers f has.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt } from "../src/probe.ts";
import { linkPosition } from "../src/produce.ts";
import { runInstanceInstruction, runProbe, runShared, runStepKind, type ProgramRun } from "../src/program.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields, sharedUses } from "../src/shared.ts";
import { contributorsAt, strictMisses } from "../src/strict.ts";
import { calculationProbe, calculationProbeUse, calculationQuestion, calculationUses } from "../src/calculation.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { basisItem, claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { offer, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { REF_KEY_T, refKey } from "./hand.ts";
import { BODY, REF } from "./inside-fixture.ts";
import {
  answerHex, ar, basisOf, bs, candidatesHex, clean, columnTotals, D_T, evaluationOf, GRID_UNAVAILABLE, hex, holdAt, I_T, invocationHex, P_T, pointersResp, qPtr,
  readyInputs, wantedHex,
  READY, READY_FILE, READY_PIN, readyModel, readyRun, handReplay, responseItem, sha, sized, streamHex, tx, unhex, verifyReady,
  type Binding, type ReadyRun,
} from "./ready-fixture.ts";
import { calculationPositions, runPositions, runReportEvidence } from "./ready-paths.ts";

const EXAMPLE = {
  answer: [336, "7fe6678810dfcf8d7304219e53867fd238be8b8fbba57019fe1c6ccbcc78287e"],
  candidates: [720, "3cc816644b49003cf22417a9f7801d0eb512f42d524a3be1486de8d83f74460c"],
  invocation: [196, "a504f9c7f8174ba3dd1132ad79b9f0e56a56d045d59a51aff8f1d284c541332c"],
  evaluation: [2086, "8380930a8a53f08c1bccf06a60b7d8b32ee2305af96e368122b6288cbe55ac5b"],
  basis: [1629, "26a658641eea699fd06c0af5b57ef799afaee206949fb2876ab1dba34fdc3988"],
  replay: [98, "e54498b31156fa251107e948c21cd5e7f0fb6eb3c166d8ca5a441aae84ac9ae3"],
} as const;
const STREAM = "04 00 02 01 03 02 00 02 01 03 00 02 02 00 00 00 01";
const LEVELS = {
  answer: [196, "e97e043f0771c817c6d33788ee3d9c87c3a116732bf56b4e795374194221becd", "b4e22d8262fa869cbf972add4821a62660fe5c1d7300e77a4ade794aad580d13"],
  candidates: [200, "76ec1ae6c3dea730cf03644131f4b6aff9ee9844210c5631d5737e96e42bc18d", "be125d1f6ca13edbd265157ff79a92362c4d24bd9200af777a25a6bee64291dd"],
  basis: [195, "864c54e29e23e019302693198b22f1c8b53a84141037de5733d7d144d79f761d", "f9d7221633905b8a0d9fffda78af22e15004542c828158c00813d446eb76e730"],
  replay: [196, "a504f9c7f8174ba3dd1132ad79b9f0e56a56d045d59a51aff8f1d284c541332c", "e54498b31156fa251107e948c21cd5e7f0fb6eb3c166d8ca5a441aae84ac9ae3"],
} as const;
type Level = keyof typeof LEVELS;
const REPORTS_ALONE = {
  answer: [360, "fef8d9590f9985fbd47dac27d4de04deed2486284d59545d4c1302b2866d986a"],
  candidates: [369, "8df7ad1893ab67e5ecc79fca4076f576137fa82a2d5bff45332b90a88fdc2f32"],
  invocation: [194, "8e8e872f237892820a7f8e1bc965e5629378daeb89d98f03c7455e6d2ea54635"],
  evaluation: [2086, "f7c48fa7cd359157bcc41a3ca5aef4acd62be0b3a4d972df794dfb4faf60d87c"],
  basis: [982, "a9c17257fcfad074e18aa9ccc06faeed54f59ec02761df515d6d8bc982c51c77"],
  replay: [98, "7fe75856786b0e5abcd50ad67b36273b1089ff3fb348d7651a668babc9fe8567"],
} as const;
const COLUMNS = {
  answer: [4, 12320, "9737de6a35e0b7cf312e3c538d6206c95f55cebcef37f87f1d469f5241c40159"],
  candidates: [22, 26316, "e214ab79a0e42c0ec012713a91242772d6bdced441ed200d4ccaf38de988a261"],
  invocation: [16, 9888, "7a2388b8af7ee9939882f957ffa3039ca77e6e7d42ca1cc879f19e188ac11d76"],
  evaluation: [64, 53344, "e7805f1a6371fc74ecab31165dd3f6d6647cd48f275b0ae32f7f1a76c10f2074"],
  basis: [34, 50804, "a0bf6618cdad63ceb7a734f2ed9f07cd0ee1af4f1c7aa21ed37ba348b2297bc1"],
  replay: [64, 6272, "8c366a4e3a6980dde16276bf4de02b08fd23a91f61b4512a9f7818de1469e3cb"],
  positions: [24, 536, "0c2c6ac2b14d342691296c4dcf7e220cf1c3b7a942e2810606bbe1dfbda1a9d8"],
} as const;

const GRAPH = graphOf(READY, []);
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof readyRun> }>();
function report(o: ReadyRun = {}) {
  const k = JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
  if (!cache.has(k)) {
    const p = readyRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const stripSpaces = (s: string) => s.replaceAll(" ", "");

// The grid of §52: revisions outermost, then bindings L,R / R,L / L / R, then masks 0–3 innermost.
const REVS = ["04", "05", "06", "07"] as const;
const BINDINGS: readonly Binding[] = ["LR", "RL", "L", "R"];
const MASKS = [[], ["a"], ["f"], ["a", "f"]] as const;
const GRID: readonly ReadyRun[] = REVS.flatMap((rev) => BINDINGS.flatMap((binding) => MASKS.map((wanted) => ({ rev, binding, wanted: [...wanted] }))));

describe("§52: Ready and the hand model", () => {
  test("478 octets at the published pin, byte for byte the vector file", () => {
    assert.deepEqual([unhex(READY).length, sha(READY)], READY_PIN);
    assert.equal(READY, READY_FILE);
  });

  test("the report table, the exclusion, the strict union and the retained forms, from the model alone", () => {
    const m = readyModel();
    // | Report row | Component | Key | Disposition | Probe demand | Table | Strict demand | Retained |
    const table = m.reports.map((r, i) => {
      const t = m.table.findIndex((e) => e.comp === r.comp && e.key === r.key);
      const s = m.stricts.findIndex((x) => x.comp === r.comp && x.key === r.key);
      const e = m.table[t]!;
      const retained = e.strict ? (e.resp === pointersResp(holdAt("04")[e.comp], e.key) && m.stricts[s]!.rows.length === 0 ? "typed empty set" : `${m.stricts[s]!.rows.length === 2 ? "two" : m.stricts[s]!.rows.length} rows`) : e.unavailable ? "null" : "digest";
      return [i, r.comp, r.key, r.unavailable ? "unavailable" : "complete", r.demand, t, s < 0 ? "—" : s, retained];
    });
    assert.deepEqual(table, [
      [0, "L", "a", "complete", 0, 0, 0, "two rows"],
      [1, "L", "f", "complete", 2, 1, "—", "digest"],
      [2, "R", "a", "complete", 1, 2, 1, "typed empty set"],
      [3, "R", "f", "unavailable", 3, 3, "—", "null"],
    ]);
    assert.deepEqual(m.ok, ["a"], "only report 3 passes bad, so wanted row 0 (a) reaches fetch");
    // The strict union: a's inference then uses, from L's local rows 0 then 1 at authored positions 1 then 0.
    assert.deepEqual(m.found.map((f) => [f.hit.ref, f.hit.role, f.hit.position, f.copies]), [["a", "inference", 1, [[0, 0]]], ["a", "uses", 0, [[0, 1]]]]);
    assert.equal(streamHex(m.positions), STREAM);
    // Ref order a < f.
    assert.ok(Buffer.compare(unhex(REF.a!), unhex(REF.f!)) < 0);
    // §52's figures of the original selection, by hand (see ./ready-fixture.ts, "Work").
    assert.equal(m.uses.length, 6);
    assert.equal(m.uses.length * unhex(qPtr(holdAt("04").L, "a")).length, 558, "six q of 93 octets");
    assert.equal(m.uses.length * unhex(clean(ar(REF_KEY_T, refKey(REF.a!)))).length, 270, "six key pairs of 45 octets");
  });
});

describe("§52: the example, the levels and the selections", () => {
  test("six items at the published sizes, each by hand; Positions from links on execution and calculation; L's digest says nothing about f's rows", () => {
    const r = report();
    const m = readyModel();
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), EXAMPLE[k], k);
    assert.equal(r.items.answer, answerHex(m));
    assert.equal(r.items.candidates, candidatesHex(m));
    assert.equal(r.items.invocation, invocationHex());
    assert.equal(r.items.evaluation, evaluationOf(r.items.invocation, m));
    assert.equal(r.items.basis, basisOf(m));
    assert.equal(r.items.replay, handReplay(r.items.evaluation, r.items.basis));
    // Four requests: strict true at L·a and R·a, false at L·f and R·f; eight authentications.
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual(arrayItems(ev[6]!).map((q) => arrayItems(q)[3]), ["f5", "f4", "f5", "f4"]);
    assert.equal(arrayItems(ev[7]!).length, 8);
    // The four retained forms of the Basis: pair, digest, pair (the typed empty set), null.
    const forms = [0, 1, 2, 3].map((i) => basisRequest(basisItem(r.items.basis), i).response.form);
    assert.deepEqual(forms, ["rows", "commitment", "rows", "unavailable"]);
    const commitment = basisRequest(basisItem(r.items.basis), 1).response;
    assert.ok(commitment.form === "commitment");
    assert.equal(hex(commitment.commitment), sha(pointersResp(holdAt("04").L, "f")), "L's digest of its one-row answer at f");
    // Positions from actual links, both ways.
    assert.equal(streamHex(runPositions(r.run, r.p.r.links!)), STREAM);
    const calc = calculated(r.items.basis, GRAPH);
    assert.equal(streamHex(calculationPositions(calc)), STREAM);
    // Dispositions, qualifications and commitments of each report on execution, in result order.
    assert.deepEqual(runReportEvidence(r.run), [
      { disposition: "complete", qualification: 1, digest: sha(pointersResp(holdAt("04").L, "a")), issuers: 1 },
      { disposition: "complete", qualification: 1, digest: sha(pointersResp(holdAt("04").L, "f")), issuers: 1 },
      { disposition: "complete", qualification: 1, digest: sha(pointersResp(holdAt("04").R, "a")), issuers: 1 },
      { disposition: "unavailable", qualification: 1, digest: null, issuers: 1 },
    ]);
    // The calculation derives the same dispositions from the three forms, never from rows.
    const forms2 = [0, 1, 2, 3].map((u) => calculationProbeUse(calc, u).form);
    assert.deepEqual(forms2, ["rows", "rows", "commitment", "unavailable"], "probe uses in demand order: L·a, R·a, L·f, R·f");
    assert.equal(calculationUses(calc), 6);
    assert.equal(calculationQuestion(calc, 1).qualification, 1);
  });

  test("offline: the claim verifies with every original route closed; only L·a and R·a are delivered, in first strict order", () => {
    const r = report();
    const v = verifyReady(claimOfItems(r.items));
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), [0, 2], "no answer for L·f or R·f, even though L holds f");
  });

  test("follow each found row and the excluded key back through the match and the reports to the stores", () => {
    const r = report();
    const run = r.run;
    const shared = runShared(run);
    // found row 0 → fetch demand 0 → L's pointers answer at a, local row 0: a's inference at position 1.
    const fetch = runInstanceInstruction(run, 0, 3);
    assert.ok(fetch.executed && fetch.read !== null && fetch.step === 1);
    assert.equal(runStepKind(run, 1), "read");
    for (const [row, pos] of [[0, 1], [1, 0]] as const) {
      const [c] = contributorsAt(fetch.read, row);
      assert.deepEqual(c, { demand: 0, row });
      const e = sharedEntry(shared, 1, "read", 0);
      const f = sharedEntryFields(shared, e);
      assert.equal(f.name, "L");
      assert.ok(f.demand.mode === "strict");
      const ev = rowEvidence(f.demand.response, row);
      assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [REF.a, hex(BODY.a!), pos]);
      // The same entry was first used by the probe at demand 0: its report is row 0, complete.
      assert.deepEqual(sharedUses(shared, e), [{ step: 0, kind: "probe", demand: 0 }, { step: 1, kind: "read", demand: 0 }]);
    }
    // R's completed miss at a.
    assert.deepEqual(strictMisses(fetch.read), [1]);
    // The excluded key f: ok's match decision for wanted row 1 is false (a match in bad), its group
    // holds bad row 0, whose where link is check row 3, whose demand 3 is R's unavailable report.
    const ok = runInstanceInstruction(run, 0, 2);
    assert.ok(ok.executed && ok.operation !== null);
    const ml = ok.operation.links();
    assert.ok(ml.kind === "match");
    assert.deepEqual([ml.decisions, ml.kept], [[true, false], [0]], "wanted a is kept, f is excluded");
    const g = ml.groups[1];
    assert.ok(g !== null && g !== undefined);
    assert.deepEqual(ok.operation.group(g), [0], "f's group in bad is bad row 0");
    const bad = runInstanceInstruction(run, 0, 1);
    assert.ok(bad.executed && bad.operation !== null);
    const wl = bad.operation.links();
    assert.ok(wl.kind === "where");
    assert.deepEqual([wl.decisions, wl.kept], [[false, false, false, true], [3]], "only report 3 is unavailable");
    const pr = runProbe(run, 0);
    const link = reportAt(pr.reports, 3);
    assert.deepEqual([link.key, link.component, link.demand], [1, 1, 3], "key f, component R, demand 3");
    const d = demandAt(pr.demands, 3);
    const cov = inspectCoverage(d.coverage);
    assert.deepEqual([cov.disposition, cov.digest], ["unavailable", null]);
    const { o, z } = stipulated(qPtr(holdAt("04").R, "f"), null);
    assert.deepEqual([hex(cov.issuers[0]!.observation.ref), hex(cov.issuers[0]!.receipt!.ref)], [sha(o), sha(z)]);
    const e3 = sharedEntry(shared, 0, "probe", 3);
    assert.equal(linkPosition(r.p.r.links!, e3), 3, "table position 3 retains null");
    assert.equal(sharedEntryFields(shared, e3).demand.mode, "probe");
    // On a calculation: the same probe report 3 leads to use 3 and table entry 3, unavailable.
    const calc = calculated(r.items.basis, GRAPH);
    assert.equal(calculationProbe(calc, 0).reports, 4);
    assert.deepEqual([calculationProbeUse(calc, 3).entry, calculationProbeUse(calc, 3).form, calculationProbeUse(calc, 3).report], [3, "unavailable", 3]);
  });

  test("the level table: each claim verifies only under its own level; another question, binding or selection refuses", () => {
    const x = report().items;
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const invocation = invocationHex({}, level);
      const ev = arrayItems(x.evaluation);
      ev[3] = "5820" + sha(invocation);
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], LEVELS[level], level);
      assert.equal(arrayItems(claim.replay)[4], "5820" + sha(x.basis), "the same Basis");
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyReady(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
    const own = claims.get("replay")!;
    assert.equal(verifyReady(own, { wanted: ["a"] }).r.ok, false, "another question");
    assert.equal(verifyReady(own, { binding: "RL" }).r.ok, false, "another binding");
    assert.equal(verifyReady(own, { candidates: ["reports"] }).r.ok, false, "another selection");
  });

  test("reports alone: four entries, three digests and a null, eight authentications, no delivery even at L for a", () => {
    const o: ReadyRun = { answers: ["reports"], candidates: [] };
    const r = report(o);
    for (const k of Object.keys(REPORTS_ALONE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), REPORTS_ALONE[k], k);
    // By hand: only check runs; every entry is probe-only.
    const m = readyModel(o);
    const table = m.table.map((e) => ({ ...e, strict: false }));
    assert.equal(r.items.evaluation, evaluationOf(r.items.invocation, m, table));
    assert.deepEqual([0, 1, 2, 3].map((i) => basisRequest(basisItem(r.items.basis), i).response.form), ["commitment", "commitment", "commitment", "unavailable"]);
    assert.equal(arrayItems(arrayItems(r.items.evaluation)[7]!).length, 8);
    assert.ok(!r.p.log.some((x) => (x as { kind: string }).kind === "answer"), "no answer callback at all");
    const v = verifyReady(claimOfItems(r.items), o);
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), []);
    // The earlier commitments can be checked against the deliveries of a later found selection.
    for (const [i, comp, key] of [[0, "L", "a"], [2, "R", "a"]] as const) {
      const q = basisRequest(basisItem(r.items.basis), i).response;
      assert.ok(q.form === "commitment");
      assert.equal(hex(q.commitment), sha(pointersResp(holdAt("04")[comp], key)));
    }
    // Selecting found requires both responses at a, even for someone who verified reports.
    const full = report();
    assert.deepEqual(answersOf(verifyReady(claimOfItems(full.items)).log), [0, 2]);
  });

  test("eligible alone with reports designated needs no delivery; found designated beside reports alone is invalid-binding at the root", () => {
    const r = report({ answers: ["eligible"], candidates: ["reports"] });
    assert.ok(!r.p.log.some((x) => (x as { kind: string }).kind === "answer"));
    assert.equal(verifyReady(claimOfItems(r.items), { answers: ["eligible"], candidates: ["reports"] }).r.ok, true);
    const bad = readyRun({ answers: ["reports"], candidates: ["found"] });
    assert.equal(refusal(bad.r.outcome), "invalid-binding []");
    assert.equal(bad.log.length, 0, "before any store callback");
  });
});

describe("§52: what failed?", () => {
  const R = holdAt("04").R;
  test("withhold R's observation at f: check is incomplete at instructions[0] even with L's report; the original Replay fails", () => {
    const vary: Vary = (s) => {
      const q = qPtr(R, "f");
      const ev = stipulated(q, null);
      s.R!.held.set(sha(ev.o), () => ({ bodies: [], proofs: [] }));
    };
    const p = readyRun({ vary });
    assert.equal(refusal(p.r.outcome), "incomplete [[\"instructions\",0]]");
    assert.equal(verifyReady(claimOfItems(report().items), { vary }).r.ok, false);
    assert.equal(verifyReady(claimOfItems(report({ answers: ["reports"], candidates: [] }).items), { vary, answers: ["reports"], candidates: [] }).r.ok, false);
  });

  test("withhold R's typed empty set at a: reports alone still verifies; with found, fetch is incomplete at instructions[3]; the original fails", () => {
    const vary: Vary = (s) => withhold(s.R!, qPtr(R, "a"), pointersResp(R, "a"));
    const alone = report({ answers: ["reports"], candidates: [] });
    assert.equal(verifyReady(claimOfItems(alone.items), { vary, answers: ["reports"], candidates: [] }).r.ok, true);
    const p = readyRun({ vary });
    assert.equal(refusal(p.r.outcome), "incomplete [[\"instructions\",3]]");
    assert.equal(verifyReady(claimOfItems(report().items), { vary }).r.ok, false);
  });

  test("Basis edits: R's strict empty set as its digest, or L's full answer at f, each fail calculation and verification", () => {
    const r = report();
    const m = readyModel();
    const items = m.table.map(responseItem);
    // R·a strict: replace its pair by the correct digest. The probe can use it; the strict use cannot.
    const ra = [...items];
    ra[2] = "5820" + sha(m.table[2]!.resp);
    const editA = basisOf(m, {}, m.table, ra);
    assert.equal(stage(editA, GRAPH), "fail");
    // R·a strict: null in place of its typed empty set is not an empty answer.
    const rn = [...items];
    rn[2] = "f6";
    assert.equal(stage(basisOf(m, {}, m.table, rn), GRAPH), "fail");
    // Apart: probe {f} and read {a} over L,R, so R·a is strict and never probed. Its typed empty set
    // replaced by null fails at the strict use itself, with the probe's outputs unchanged.
    const apart = clean(program({
      params: [decl.param("wanted", "relation", I_T), decl.param("other", "relation", I_T)], slots: [decl.slot("u")],
      instructions: [decl.ins("check", ar(tx("probe"), tx("u"), tx("pointers"), opd("other"))), decl.ins("fetch", ar(tx("read"), tx("u"), tx("pointers"), opd("wanted")))],
      outputs: [decl.out("found", P_T, opd("fetch", "rows")), decl.out("reports", D_T, opd("check", "rows"))],
    }));
    const base = readyInputs({ program: apart, wanted: ["a"] });
    const ap = retain({ ...base, args: () => [...base.args(), ["other", valueOf(wantedHex(["f"]))] as const], answers: ["found", "reports"], candidates: [] });
    assert.ok(ap.r.outcome.ok, refusal(ap.r.outcome));
    const apItems = itemsOf(ap);
    const apGraph = graphOf(apart, []);
    assert.equal(stage(apItems.basis, apGraph), "pass");
    const reqs = arrayItems(arrayItems(apItems.basis)[9]!);
    const rIdx = reqs.findIndex((q) => arrayItems(q)[0] === clean(tx("R")) && !arrayItems(q)[5]!.startsWith("f6") && !arrayItems(q)[5]!.startsWith("5820"));
    assert.equal(rIdx, 2, "R·a is table entry 2, a strict typed empty set");
    const nulled = arrayItems(apItems.basis);
    const e2 = arrayItems(reqs[2]!);
    e2[5] = "f6";
    reqs[2] = ar(...e2);
    nulled[9] = ar(...reqs);
    assert.equal(stage(ar(...nulled), apGraph), "fail");
    // L·f probe-only: supply the full pair instead of the digest. The rows are surplus to the demands.
    const lf = [...items];
    lf[1] = responseItem({ ...m.table[1]!, strict: true });
    const editF = basisOf(m, {}, m.table, lf);
    assert.equal(stage(editF, GRAPH), "fail");
    for (const b of [editA, editF]) {
      const claim = claimOf(r.items.evaluation, b, r.items.invocation);
      assert.equal(verifyReady(claim).r.ok, false);
    }
  });

  test("L's digest at f as 32 zero octets: report and results unchanged, calculation passes, verification fails against the commitment", () => {
    const r = report();
    const m = readyModel();
    const items = m.table.map(responseItem);
    items[1] = "5820" + "00".repeat(32);
    const edited = basisOf(m, {}, m.table, items);
    assert.equal(stage(edited, GRAPH), "pass");
    const claim = claimOf(r.items.evaluation, edited, r.items.invocation);
    assert.equal(verifyReady(claim).r.ok, false);
  });

  test("R's unavailable report in Candidates changed to complete: calculation and verification both fail", () => {
    const r = report();
    const m = readyModel();
    // The edited model reports R·f complete in the candidates record only.
    const edited = { ...m, reports: m.reports.map((x) => ({ ...x, unavailable: false })) };
    const b = basisOf(edited, {}, m.table);
    assert.equal(stage(b, GRAPH), "fail");
    assert.equal(verifyReady(claimOf(r.items.evaluation, b, r.items.invocation)).r.ok, false);
  });
});

describe("§52: the grid of holdings and questions", () => {
  test("64 runs: the seven columns, 160 uses of 96 entries (64 strict) and 44 found rows; Answer and Candidates equal the model's", () => {
    const all = GRID.map((o) => report(o).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) assert.deepEqual(columnTotals(all.map((i) => i[k])), COLUMNS[k], k);
    const ms = GRID.map((o) => readyModel(o));
    assert.deepEqual(columnTotals(ms.map((m) => stripSpaces(streamHex(m.positions)))), COLUMNS.positions);
    const sum = (f: (m: ReturnType<typeof readyModel>) => number) => ms.reduce((n, m) => n + f(m), 0);
    assert.deepEqual([sum((m) => m.uses.length), sum((m) => m.table.length), sum((m) => m.table.filter((e) => e.strict).length), sum((m) => m.found.length)],
      [160, 96, 64, 44]);
    GRID.forEach((o, i) => {
      assert.equal(all[i]!.answer, answerHex(ms[i]!), JSON.stringify(o));
      assert.equal(all[i]!.candidates, candidatesHex(ms[i]!), JSON.stringify(o));
    });
    // §52's two examples: at 06 with L,R, L's report for f precedes its unavailable report for a;
    // at 07 with L,R two bad rows exclude a; with R alone at 05 both keys qualify and give no rows.
    const at06 = readyModel({ rev: "06" });
    assert.deepEqual(at06.reports.slice(0, 2).map((r) => [r.comp, r.key, r.unavailable]), [["L", "f", false], ["L", "a", true]]);
    const at07 = readyModel({ rev: "07" });
    assert.deepEqual([at07.reports.filter((r) => r.unavailable).map((r) => r.key), at07.ok], [["a", "a"], ["f"]]);
    const r05 = readyModel({ rev: "05", binding: "R" });
    assert.deepEqual([r05.ok, r05.found.length], [["a", "f"], 0]);
    assert.deepEqual(GRID_UNAVAILABLE, { "04": [["R", "f"]], "05": [], "06": [["L", "a"]], "07": [["L", "a"], ["R", "a"]] });
  });

  test("every run: items by hand, Positions on execution and calculation, offline verification with the stores closed", () => {
    for (const o of GRID) {
      const m = readyModel(o);
      const r = report(o);
      const label = JSON.stringify(o);
      assert.equal(r.items.invocation, invocationHex(o), label);
      assert.equal(r.items.evaluation, evaluationOf(r.items.invocation, m), label);
      assert.equal(r.items.basis, basisOf(m, o), label);
      const want = streamHex(m.positions);
      assert.equal(streamHex(runPositions(r.run, r.p.r.links!)), want, `run ${label}`);
      assert.equal(streamHex(calculationPositions(calculated(r.items.basis, GRAPH))), want, `calculation ${label}`);
      const v = verifyReady(claimOfItems(r.items), o);
      assert.equal(v.r.ok, true, label);
      // Deliveries: exactly the strict table positions, in first strict use order.
      const firstStrict: number[] = [];
      for (const t of m.uses.slice(m.probes.length)) if (!firstStrict.includes(t)) firstStrict.push(t);
      assert.deepEqual(answersOf(v.log), firstStrict, label);
      // Inspection of the probe reports on execution: one row per demand, keys from the model.
      const pr = runProbe(r.run, 0);
      assert.equal(inspectReports(pr.reports).rows, m.reports.length, label);
    }
  });
});
