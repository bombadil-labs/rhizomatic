// Slice 3.65 (docs/alg2/3-65-census.md), evidence 1: Census of vectors/alg2/replay.md §54 on the bodies
// of discovery §9, rebuilt byte for byte; the six items by hand; Positions from actual links both ways
// on execution and on a calculation of the transported Basis; offline verification with the original
// routes closed; the four levels, each only under its own invocation; the 32-run grid with its seven
// columns; the probe-only selection; 0a's typed misses against a commitment, null and a missing entry;
// 0b's unavailable report; and both key relations of typed bytes §2, supplied and computed. Every
// expected figure is derived before the witness runs: the program by the hand encoders of
// ./census-fixture.ts, every report, strict demand, table position, Header copy and catalog row by its
// hand model, the items by hand, and the columns and digests from §54's published values.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt } from "../src/probe.ts";
import { checkProgram, resolveProgram, runInstanceInstruction, runProbe, runShared, type ProgramRun } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { table } from "./calls-fixture.ts";
import { calculationProbeUse, calculationUses } from "../src/calculation.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { decl, opd, program, X } from "./policy-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { basisItem, claimOf } from "./question-fixture.ts";
import { claimOfItems, itemsOf, type Items6 } from "./accord-fixture.ts";
import { stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { ALL_KEY, ALL_KEY_T, author as authorOf, header, J, K, observation, OBSERVATION, wrap } from "./hand.ts";
import { W } from "./inside-fixture.ts";
import { allResp, answerHex, ar, askHex, basisOf, C_CHECK, C_FETCH, C_REFS, candidatesHex, CENSUS, CENSUS_FILE, CENSUS_OUTPUTS, CENSUS_PIN, census, censusModel, censusRun, clean, columnTotals, evaluationOf, hex, holdAt, invocationHex, qAll, refOrder, handReplay, responseItem, sha, sized, streamHex, tx, unhex, verifyCensus, ASK_T, CAT_T, type Binding, type CensusRun } from "./census-fixture.ts";
import { calcCensusPositions, runCensusPositions } from "./census-paths.ts";

const EXAMPLE = {
  answer: [357, "61c9ad980e76406b0cee7eae67beb671c3dea68691e2a1510bfd6a44acf1e5ba"],
  candidates: [905, "fb8a46c5d8fdcb15ec1e81c3d5c733253854b7edfbf19e6e0c79dd2310167bd7"],
  invocation: [121, "0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0"],
  evaluation: [996, "b0d4cae71b5e8cf35afc8290611769e2ea8a6c7640419dc656bf1077f7b3e397"],
  basis: [1687, "72bcf28c8cbcab2fe2edd772be6011f47690bc06f95a263208a80ac7910398f1"],
  replay: [98, "8179b9b4669cae95bcfa771ab7ab43ffd2840eaad49b2039d819800c69049408"],
} as const;
const POSITIONS = [28, "3a2c2921e69b94d02e6dd345f095ebb132bc707cc10df2d89cfc4061195b1024"] as const;
const STREAM = "02 00 01 00 01 00 01 05 00 01 01 00 01 01 00 00 02 01 00 01 03 01 01 01 04 01 00 02";
const LEVELS = {
  answer: [121, "b091fd1f9e4a5c3246ce0beaa7677d60fe7d811adf6787298bc425d0ff5f31cb", "20f997f59824b4111937b9250cfc0aeb5b0bfd1ea1175458e405c5dc2d1d6b10"],
  candidates: [125, "65798247ca3157f52f171b723aefce7edcfd0da0a743a534e705ad8443970dda", "6c303ed540732a4b47cd6e56d69dbd40e4ca9a95290ce084f4322cb1136ded47"],
  basis: [120, "4dbaae15f0cff09fd7da37436d6172f4bdc87982cbdbac4e68f857c61de1f7f5", "da750dbc9c7a330708104eebd8ade9f5636e702304c6208d70c003c0c9cbb5b8"],
  replay: [121, "0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0", "8179b9b4669cae95bcfa771ab7ab43ffd2840eaad49b2039d819800c69049408"],
} as const;
type Level = keyof typeof LEVELS;
const COLUMNS = {
  answer: [9, 6144, "c607ea2d46eef1cda7da643d37a8d4ef1b6ccbfa6e53e5425a70dcd7f4cac289"],
  candidates: [9, 13240, "ff4cb289f3915e8d744647c9d6db580dfb6cb1e9d73525176ed7b719da022406"],
  invocation: [8, 3648, "1c6123890a1857f5a1d644c71b6d43aa5474005b16260cc44e7778f5661a86c0"],
  evaluation: [32, 13592, "fb68f74f093d3b8f02636c3e24c147765aa7e71b6bc892222d9f5a46607ee5a9"],
  basis: [17, 22014, "3372421e00a19dc086e5321dc6b60c556e014cfa5dd80633e052c4001f9dabbb"],
  replay: [32, 3136, "84bc2b1cc7a3e8b91388b1b4dde4870a4b381551896e53bc637773d88bbcb31f"],
  positions: [12, 300, "9abfd3f75b11461b4302075b1e82cc37b5ed11522817b0aafa03b072181ee8b4"],
} as const;
const REPORTS_ONLY = {
  invocation: "139217920047510394f96b9bf54f36e34702376f44bcab37e2c6c35dee7e4906",
  basis: "978e0864734497b573bdb34b329539343f2f576e7c62665eda58fb376a09f7ae",
  replay: "e6905074f66dbf4df4527a40455919b779cc2f41b3e4e4cc427d969db2f0d41b",
} as const;

const GRAPH = graphOf(CENSUS, []);
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof censusRun> }>();
function report(o: CensusRun = {}) {
  const k = JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
  if (!cache.has(k)) {
    const p = censusRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const kinds = (log: readonly unknown[]) => log.map((x) => (x as { kind: string }).kind);

// The grid of §54: revisions outermost, then L,R / R,L / L / R, then ask empty and singleton innermost.
const REVS = ["04", "08", "09", "0a"] as const;
const BINDINGS: readonly Binding[] = ["LR", "RL", "L", "R"];
const GRID: readonly CensusRun[] = REVS.flatMap((rev) => BINDINGS.flatMap((binding) => [false, true].map((singleton) => ({ rev, binding, singleton }))));

describe("§54: Census and the hand model", () => {
  test("405 octets at the published pin, byte for byte the vector file", () => {
    assert.deepEqual([unhex(CENSUS).length, sha(CENSUS)], CENSUS_PIN);
    assert.equal(CENSUS, CENSUS_FILE);
  });

  test("Ref order g,a,f,j,h; Header order is Ref order; the model's stream, uses and work figures", () => {
    assert.deepEqual(refOrder(), ["g", "a", "f", "j", "h"]);
    // Every Header field before ref agrees across the five bodies (author K, no times, generation 2,
    // preview.1), so the typed order of the keyed Header rows is the Ref order.
    const prefix = (t: string) => clean(header(W.ref[t]!, W.spec[t]!)).split(W.ref[t]!)[0];
    assert.equal(new Set(["f", "a", "g", "h", "j"].map(prefix)).size, 1);
    const m = censusModel();
    assert.equal(streamHex(m.positions), STREAM);
    assert.deepEqual(m.catalog.map((c) => c.t), ["g", "a", "f", "j", "h"]);
    assert.deepEqual(m.headers.map((h) => [h.t, h.copies]), [["g", [[1, 0]]], ["a", [[0, 0]]], ["f", [[0, 1]]], ["j", [[1, 1]]], ["h", [[0, 2]]]]);
    // For a the contributor is L's first Header; for f, L's second.
    assert.deepEqual(m.uses, [0, 1, 0, 1]);
    // q octets: four uses of a 48-octet all question; key pairs: four of five octets.
    assert.equal(unhex(qAll(holdAt("04").L)).length, 48);
    assert.equal(m.uses.length * unhex(qAll(holdAt("04").L)).length, 192);
    assert.equal(unhex(clean(ar(ALL_KEY_T, ALL_KEY))).length, 5);
  });
});

describe("§54: the example, the levels and verification", () => {
  test("six items at the published sizes, each by hand; Positions from links on execution and calculation", () => {
    const r = report();
    const m = censusModel();
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(r.items[k]), EXAMPLE[k], k);
    assert.equal(r.items.answer, answerHex(m));
    assert.equal(r.items.candidates, candidatesHex(m));
    assert.equal(r.items.invocation, invocationHex());
    assert.equal(r.items.evaluation, evaluationOf(r.items.invocation, "04", m.S, m.table));
    assert.equal(r.items.basis, basisOf(m));
    assert.equal(r.items.replay, handReplay(r.items.evaluation, r.items.basis));
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual(arrayItems(ev[6]!).map((q) => arrayItems(q)[3]), ["f5", "f5"], "both all entries are strict");
    assert.equal(arrayItems(ev[7]!).length, 4, "two observations and two receipts");
    assert.deepEqual([0, 1].map((i) => basisRequest(basisItem(r.items.basis), i).response.form), ["rows", "rows"]);
    const pos = runCensusPositions(r.run, r.p.r.links!);
    assert.equal(streamHex(pos), STREAM);
    assert.deepEqual(sized(Buffer.from(pos).toString("hex")), POSITIONS);
    const calc = calculated(r.items.basis, GRAPH);
    assert.equal(streamHex(calcCensusPositions(calc)), STREAM);
    // The calculation derives both reports from the pairs, never from rows: both uses read "rows".
    assert.deepEqual([0, 1].map((u) => calculationProbeUse(calc, u).form), ["rows", "rows"]);
    assert.equal(calculationUses(calc), 4);
  });

  test("both reports complete with qualification none-observed, each K's receipt and J's observation of its exact all question", () => {
    const r = report();
    const pr = runProbe(r.run, 0);
    assert.equal(inspectReports(pr.reports).rows, 2);
    for (const [u, comp] of [[0, "L"], [1, "R"]] as const) {
      const d = demandAt(pr.demands, reportAt(pr.reports, u).demand);
      const c = inspectCoverage(d.coverage);
      const q = qAll(holdAt("04")[comp]);
      assert.deepEqual([c.disposition, c.qualification, c.digest === null ? null : hex(c.digest)], ["complete", 1, sha(allResp(holdAt("04")[comp]))]);
      const { o, z } = stipulated(q, allResp(holdAt("04")[comp]));
      assert.deepEqual([hex(c.issuers[0]!.observation.ref), hex(c.issuers[0]!.receipt!.ref)], [sha(o), sha(z)]);
    }
  });

  test("offline: the claim verifies with every original route closed; both all responses delivered in first strict order", () => {
    const v = verifyCensus(claimOfItems(report().items));
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), [0, 1]);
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
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyCensus(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
    const own = claims.get("replay")!;
    assert.equal(verifyCensus(own, { singleton: false }).r.ok, false, "another question");
    assert.equal(verifyCensus(own, { binding: "RL" }).r.ok, false, "another binding");
    assert.equal(verifyCensus(own, { candidates: [] }).r.ok, false, "another selection");
  });
});

describe("§54: what changes when a store has no bodies?", () => {
  test("the 32-run grid: seven columns, 48 uses, 24 table entries, 40 catalog rows and 42 Header copies; Positions from links", () => {
    const items = GRID.map((o) => report(o).items);
    const models = GRID.map((o) => censusModel(o));
    const positions = GRID.map((o, i) => {
      const r = report(o);
      const s = runCensusPositions(r.run, r.p.r.links!);
      assert.deepEqual(s, models[i]!.positions, `links ${JSON.stringify(o)}`);
      return Buffer.from(s).toString("hex");
    });
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      assert.deepEqual(columnTotals(items.map((x) => x[k])), COLUMNS[k], k);
    }
    assert.deepEqual(columnTotals(positions), COLUMNS.positions);
    // Each item by hand.
    GRID.forEach((o, i) => {
      const m = models[i]!;
      const x = items[i]!;
      assert.equal(x.answer, answerHex(m), `answer ${i}`);
      assert.equal(x.candidates, candidatesHex(m), `candidates ${i}`);
      assert.equal(x.invocation, invocationHex(o), `invocation ${i}`);
      assert.equal(x.evaluation, evaluationOf(x.invocation, o.rev!, m.S, m.table), `evaluation ${i}`);
      assert.equal(x.basis, basisOf(m, o), `basis ${i}`);
    });
    const sum = (f: (m: ReturnType<typeof censusModel>) => number) => models.reduce((n, m) => n + f(m), 0);
    assert.deepEqual([sum((m) => m.uses.length), sum((m) => m.table.length), sum((m) => m.catalog.length), sum((m) => m.headers.reduce((n, h) => n + h.copies.length, 0))],
      [48, 24, 40, 42]);
  });

  test("08 with R,L: a's two copies (0,1) and (1,0); its single catalog row survives removing either copy", () => {
    const m = censusModel({ rev: "08", binding: "RL" });
    const a = m.headers.find((h) => h.t === "a")!;
    assert.deepEqual(a.copies, [[0, 1], [1, 0]]);
    const r = report({ rev: "08", binding: "RL" });
    assert.deepEqual(runCensusPositions(r.run, r.p.r.links!), m.positions);
    // Remove R's or L's copy of a by holding a at one store only: the catalog row stays.
    for (const binding of ["L", "R"] as const) {
      const one = censusModel({ rev: "08", binding });
      assert.ok(one.catalog.some((c) => c.t === "a"));
    }
  });

  test("08: follow a to both stores under both slot orders, (0,0) and (1,1) on L,R; (0,1) and (1,0) on R,L, each to its own all entry", () => {
    for (const [binding, copies] of [["LR", [[0, 0], [1, 1]]], ["RL", [[0, 1], [1, 0]]]] as const) {
      const m = censusModel({ rev: "08", binding });
      assert.deepEqual(m.headers.find((h) => h.t === "a")!.copies, copies, binding);
      const r = report({ rev: "08", binding });
      const fetch = runInstanceInstruction(r.run, 0, 1);
      assert.ok(fetch.executed && fetch.read !== null);
      const row = m.headers.findIndex((h) => h.t === "a");
      const shared = runShared(r.run);
      const back = contributorsAt(fetch.read, row).map((c) => {
        const e = sharedEntry(shared, 1, "read", c.demand);
        const f = sharedEntryFields(shared, e);
        assert.ok(f.demand.mode === "strict");
        assert.equal(hex(rowEvidence(f.demand.response, c.row).ref), W.ref.a);
        return [f.name, linkPosition(r.p.r.links!, e)];
      });
      assert.deepEqual(back, binding === "LR" ? [["L", 0], ["R", 1]] : [["R", 1], ["L", 0]], binding);
    }
  });

  test("0a with L,R: the empty input gives Positions 00 00; the singleton two reports, four uses, two typed empty responses, no catalog rows", () => {
    const empty = report({ rev: "0a", singleton: false });
    assert.equal(streamHex(runCensusPositions(empty.run, empty.p.r.links!)), "00 00");
    assert.equal(empty.p.log.length, 0, "zero keys make no requests");
    const one = report({ rev: "0a" });
    const m = censusModel({ rev: "0a" });
    assert.deepEqual([m.reports.length, m.uses.length, m.catalog.length], [2, 4, 0]);
    assert.deepEqual(runCensusPositions(one.run, one.p.r.links!), m.positions);
    const empties = [0, 1].map((i) => basisRequest(basisItem(one.items.basis), i).response);
    for (const e of empties) assert.ok(e.form === "rows");
    assert.deepEqual([0, 1].map((i) => responseItem(m.table[i]!)), m.table.map((e) => "82" + clean(e.resp).slice(clean("85" + tx("rhizomatic.value") + "02" + tx("preview.1")).length)));
  });

  test("0a: withholding either typed empty response defeats verification; a fresh strict run missing it is incomplete at instructions[1]", () => {
    const claim = claimOfItems(report({ rev: "0a" }).items);
    for (const comp of ["L", "R"] as const) {
      const vary: Vary = (s) => withhold(s[comp]!, qAll(holdAt("0a")[comp]), allResp(holdAt("0a")[comp]));
      assert.equal(verifyCensus(claim, { rev: "0a", vary }).r.ok, false, comp);
      assert.equal(refusal(censusRun({ rev: "0a", vary }).r.outcome), 'incomplete [["instructions",1]]', comp);
      // The probe alone needs no delivery.
      assert.equal(refusal(censusRun({ rev: "0a", vary, answers: ["reports"], candidates: [] }).r.outcome), "ok", comp);
    }
  });

  test("0a: a typed miss, a commitment, null and a missing entry are four different Basis forms; only the typed miss serves the read", () => {
    const strict = report({ rev: "0a" });
    const probeOnly = report({ rev: "0a", answers: ["reports"], candidates: [] });
    assert.deepEqual(basisRequest(basisItem(strict.items.basis), 0).response.form, "rows");
    const c = basisRequest(basisItem(probeOnly.items.basis), 0).response;
    assert.ok(c.form === "commitment");
    assert.equal(hex(c.commitment), sha(allResp(holdAt("0a").L)), "the digest of the typed empty Set, not its rows");
    // The full selection on the commitment, on null or with L's entry removed: never a strict miss.
    const m = censusModel({ rev: "0a" });
    const commitment = basisOf(m, { rev: "0a" }, m.table, ["5820" + sha(allResp(holdAt("0a").L)), responseItem(m.table[1]!)]);
    assert.equal(stage(commitment, GRAPH), "fail", "the strict use needs the pair");
    const nulled = basisOf(m, { rev: "0a" }, m.table, ["f6", responseItem(m.table[1]!)]);
    assert.equal(stage(nulled, GRAPH), "fail", "null is an unavailable report, never a miss");
    const missing = basisOf(m, { rev: "0a" }, m.table.slice(1));
    assert.notEqual(stage(missing, GRAPH), "pass", "a missing entry");
    assert.equal(stage(strict.items.basis, GRAPH), "pass");
  });
});

describe("§54: substitutions and silence", () => {
  test("L's strict pair replaced by its correct digest fails calculation; the probe-only digest replaced by zeros passes it and fails verification", () => {
    const m = censusModel();
    const asDigest = basisOf(m, {}, m.table, ["5820" + sha(m.table[0]!.resp), responseItem(m.table[1]!)]);
    assert.equal(stage(asDigest, GRAPH), "fail", "the strict use needs the pair");
    const o: CensusRun = { answers: ["reports"], candidates: [] };
    const probeOnly = report(o);
    const pm = censusModel({ ...o, probeOnly: true });
    const zeros = basisOf(pm, o, pm.table, ["5820" + "00".repeat(32), responseItem(pm.table[1]!)]);
    assert.equal(stage(zeros, GRAPH), "pass", "a commitment is checked only against the signed evidence");
    const claim = claimOf(probeOnly.items.evaluation, zeros, probeOnly.items.invocation);
    assert.equal(verifyCensus(claim, o).r.ok, false);
    // A surplus pair for a probe-only entry fails calculation too.
    const surplus = basisOf(pm, o, pm.table.map((e) => ({ ...e, strict: true })));
    assert.equal(stage(surplus, GRAPH), "fail");
  });

  test("silence: J's observation at R lists no receipt for the all question; incomplete at instructions[0], never unavailable", () => {
    const vary: Vary = (s) => {
      const q = qAll(holdAt("04").R);
      const o = wrap(J, OBSERVATION, observation(q, K, "05", []));
      s.R!.pins.set(clean(q), () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(o)) } }]);
      s.R!.held.set(sha(o), () => ({ bodies: [o], proofs: [authorOf(o)] }));
    };
    assert.equal(refusal(censusRun({ vary, answers: ["reports"], candidates: [] }).r.outcome), 'incomplete [["instructions",0]]');
    assert.equal(refusal(censusRun({ vary }).r.outcome), 'incomplete [["instructions",0]]');
  });
});

describe("§54: selecting reports alone and an unavailable inventory", () => {
  const o: CensusRun = { answers: ["reports"], candidates: [] };
  test("reports alone at 04: the published Invocation, Basis and Replay; commitments only; no delivery to verify", () => {
    const r = report(o);
    assert.deepEqual([sha(r.items.invocation), sha(r.items.basis), sha(r.items.replay)], [REPORTS_ONLY.invocation, REPORTS_ONLY.basis, REPORTS_ONLY.replay]);
    const m = censusModel({ ...o, probeOnly: true });
    assert.equal(r.items.basis, basisOf(m, o));
    assert.deepEqual([0, 1].map((i) => basisRequest(basisItem(r.items.basis), i).response.form), ["commitment", "commitment"]);
    assert.ok(!kinds(r.p.log).includes("answer"), "no answer callback");
    const v = verifyCensus(claimOfItems(r.items), o);
    assert.equal(v.r.ok, true);
    assert.deepEqual(answersOf(v.log), []);
  });

  test("designating headers beside reports alone is invalid-binding at the root, before any callback", () => {
    const bad = censusRun({ answers: ["reports"], candidates: ["headers"] });
    assert.equal(refusal(bad.r.outcome), "invalid-binding []");
    assert.equal(bad.log.length, 0);
  });

  test("0b: probing alone gives one complete and one unavailable report; both outputs are incomplete at instructions[1]", () => {
    const r = report({ rev: "0b", ...o });
    const pr = runProbe(r.run, 0);
    const ds = [0, 1].map((u) => inspectCoverage(demandAt(pr.demands, reportAt(pr.reports, u).demand).coverage).disposition);
    assert.deepEqual(ds, ["complete", "unavailable"]);
    assert.deepEqual([0, 1].map((i) => basisRequest(basisItem(r.items.basis), i).response.form), ["commitment", "unavailable"]);
    assert.equal(refusal(censusRun({ rev: "0b" }).r.outcome), 'incomplete [["instructions",1]]');
  });

  test("0b: withholding R's observation makes even the probe alone incomplete at instructions[0]", () => {
    const vary: Vary = (s) => {
      const q = qAll(holdAt("0b").R);
      const ev = stipulated(q, null);
      s.R!.held.set(sha(ev.o), () => ({ bodies: [], proofs: [] }));
    };
    assert.equal(refusal(censusRun({ rev: "0b", ...o, vary }).r.outcome), 'incomplete [["instructions",0]]');
    assert.equal(refusal(censusRun({ rev: "0b", vary }).r.outcome), 'incomplete [["instructions",0]]');
  });
});

describe("§54: both key relations of typed bytes §2, supplied and computed", () => {
  test("the two relations' bytes: no rows (35 octets) and one empty row (36 octets)", () => {
    const pre = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
    const none = pre + clean(askHex(false)).slice(2);
    const one = pre + clean(askHex(true)).slice(2);
    assert.deepEqual(sized(none), [35, "6afb32716ab2541ad3bbfbe02368a42e7c90d31c5b7115f67de1f123e8b470cf"]);
    assert.deepEqual(sized(one), [36, "6b941ba86a4c564f31b626b57c7f37f1c1cd3ae8be38aace78bad25d23a9f4b0"]);
    // As supplied keys: the first issues no requests and the second one per component.
    assert.deepEqual(report({ singleton: false }).p.log.length, 0);
    const pins = report().p.log.filter((x) => (x as { kind: string }).kind === "pins").map((x) => (x as { route: string }).route);
    assert.deepEqual(pins, ["L", "R"]);
  });

  // A computed key relation: project a Set({ref Ref}) parameter to the empty record. Zero rows give
  // Set({}) with no rows; several rows collapse to the one empty record (typed sets are sets).
  const PICK_T = CAT_T;
  const computed = clean(program({
    params: [decl.param("seeds", "relation", PICK_T)], slots: [decl.slot("u", "batch")],
    instructions: [
      decl.ins("keys", ar(tx("project"), opd("seeds"), X.record())),
      decl.ins("check", ar(tx("probe"), tx("u"), tx("all"), opd("keys", "rows"))),
      decl.ins("fetch", ar(tx("read"), tx("u"), tx("all"), opd("keys", "rows"))),
      decl.ins("refs", ar(tx("project"), opd("fetch", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
    ],
    outputs: [decl.out("keys", ASK_T, opd("keys", "rows")), ...CENSUS_OUTPUTS],
  }));
  const seedsHex = (xs: readonly string[]) => clean(ar(PICK_T, ar(...refOrder().filter((t) => xs.includes(t)).map((t) => ar("5820" + W.ref[t]!)))));
  test("computed from zero rows: no request; from several rows: one demand per component and the same catalog as the supplied singleton", async () => {
    const { valueOf } = await import("./retain-fixture.ts");
    const { selectionOf } = await import("./root-fixture.ts");
    const { retain } = await import("./retain-fixture.ts");
    const { storesAt, tableOf, unavailableAt } = await import("./census-fixture.ts");
    const runWith = (seeds: readonly string[]) => {
      const stores = storesAt("04", unavailableAt("04"));
      return retain({
        selection: () => selectionOf(computed, []), args: () => [["seeds", valueOf(seedsHex(seeds))]] as const,
        answers: ["catalog", "reports"], candidates: ["keys", "headers"], batch: true, table: (log) => tableOf(stores, log as never, "04"),
        assignments: [["u", [0, 1]]],
      });
    };
    const zero = runWith([]);
    assert.ok(zero.r.outcome.ok, refusal(zero.r.outcome));
    assert.equal(zero.log.length, 0);
    const several = runWith(["a", "f", "g"]);
    assert.ok(several.r.outcome.ok, refusal(several.r.outcome));
    assert.deepEqual(kinds(several.log).filter((k) => k === "pins").length, 2, "one demand per component");
    const x = itemsOf(several);
    const s = report().items;
    // The catalog and reports agree with the supplied singleton; only the program, argument and keys differ.
    const ans = (h: string) => arrayItems(arrayItems(h)[4]!);
    assert.deepEqual(ans(x.answer), ans(s.answer));
  });
});

describe("§54: who supplied permission?", () => {
  test("batch false refuses invalid-binding at slots[0] before any question, with ask empty or only reports selected; no slot decision", () => {
    for (const o of [{ batch: false }, { batch: false, singleton: false }, { batch: false, answers: ["reports"], candidates: [] }] as CensusRun[]) {
      const p = censusRun(o);
      assert.equal(refusal(p.r.outcome), 'invalid-binding [["slots",0]]', JSON.stringify(o));
      assert.equal(p.log.length, 0, "no store callback");
      assert.deepEqual(p.seen.map((d) => d.kind), ["execution"], "the execution decision, then the refusal before the slot decision");
      assert.equal(p.seen[0]!.kind === "execution" && p.seen[0]!.batch, false);
    }
  });

  test("an indexed u is invalid-program at instructions[0] even with batch true; swapping check and fetch tests the read first", () => {
    const indexed = census({ slot: "indexed" });
    const swapped = census({ slot: "indexed", instructions: [C_FETCH, C_CHECK, C_REFS] });
    for (const h of [indexed, swapped]) {
      // The program fails its own check, so no selection, binding or callback exists for any batch flag.
      assert.equal(refusal(checkProgram(unhex(h))), 'invalid-program [["instructions",0]]');
      assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h]).lookup)), 'invalid-program [["instructions",0]]');
      assert.throws(() => censusRun({ program: h, batch: true }), /invalid-program.*"instructions",0/);
    }
  });

  test("with both valid, swapping check and fetch makes the strict use first and keeps both reports", () => {
    const h = census({ instructions: [C_FETCH, C_CHECK, C_REFS] });
    const r = censusRun({ program: h });
    assert.ok(r.r.outcome.ok, refusal(r.r.outcome));
    const items = itemsOf(r);
    const base = report().items;
    assert.equal(items.answer, base.answer, "the same catalog and reports");
    assert.equal(items.candidates, base.candidates);
    const m = censusModel({ readFirst: true });
    const pos = runCensusPositions(r.r.outcome.run, r.r.links!, 0, { check: 1, fetch: 0, refs: 2 });
    assert.deepEqual(pos, m.positions);
    // The first callbacks are the read's: pins then answers at both components, then nothing new for the probe.
    assert.deepEqual(kinds(r.log).slice(0, 4), ["pins", "pins", "answer", "answer"]);
    assert.ok(!kinds(r.log).slice(4).includes("pins"), "the probe reuses the strict entries");
  });
});
