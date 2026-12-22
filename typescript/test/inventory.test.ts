// Slice 4.30 (docs/alg2/4-30-inventory.md), evidence 1 and 2: Census of vectors/alg2/replay.md §58, where
// one store observes another profile. ./inventory-fixture.ts holds the changed evidence and its
// derivations. The expected items come from the hand encoders and are compared with §58's published
// sizes and digests first, then with the witness.
//
// Derivation, for the Rust export:
//   what changes    R's report Text, R's table qualification, one observation Ref, two proofs. The two
//                   responses, five Headers, the catalog and all 28 position octets do not.
//   wrong pin       The recipient's own roster names the other observation, so the listed check fails
//                   after its roster calls and before any body lookup (15 §3, 04 §3). Nothing runs.
//   new Basis with  Calculation reads the table, so it passes with the new reports. Under §54's pins the
//   old Evaluation  program runs again on the old evidence. Its Evaluation equals the claimed one and its
//                   Basis does not: two comparisons. Under the new pins the old Evaluation fails first,
//                   at the roster.
//   table or report Calculation derives the report from the table qualification and compares, so either
//   changed alone   one alone fails there.

import assert from "node:assert/strict";
import { createPublicKey, verify as verifySignature } from "node:crypto";
import { describe, test } from "node:test";
import { basisBytes, basisRequest } from "../src/basis.ts";
import {
  calculationContributors, calculationInstruction, calculationProbe, calculationProbeReport, calculationProbeUse, calculationQuestion, calculationRead,
  calculationUse, type BasisCalculation,
} from "../src/calculation.ts";
import { runCalls, traceRoot } from "../src/calls.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { demandAt } from "../src/demands.ts";
import { evaluationAuthentication } from "../src/replay.ts";
import { reportAt } from "../src/probe.ts";
import { linkEntry, linkPosition, runBasis, type BasisLinks } from "../src/produce.ts";
import { runInstanceInstruction, runObserved, runProbe, runResults, runShared, type Decision, type ProgramRun } from "../src/program.ts";
import { encodeRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { bindRoot, rootBindingBytes, RootWork } from "../src/root.ts";
import { sharedEntry, sharedEntryFields, sharedUses } from "../src/shared.ts";
import { contributorsAt } from "../src/strict.ts";
import { itemsOf } from "./accord-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { calcCensusPositions, runCensusPositions } from "./census-paths.ts";
import {
  allBodies, allResp, answerHex, ar, basisOf, bs, candidatesHex, CENSUS, censusInputs, censusModel, censusRun, evaluationOf, evidenceOf, headerHex, hex,
  invocationHex, handReplay, sha, sized, storesAt, streamHex, tx, unavailableAt, unhex, type CensusModel, type CensusRun, type Comp,
} from "./census-fixture.ts";
import { ALL_KEY, author, message } from "./hand.ts";
import {
  ALL_CHANGED, bothHeld, changed, HOLD, INVENTORY, inventoryOf, J, K, NEW_ALL, newCensus, offline, OLD_ALL, OTHER_TEXT, proofOrder, Q_ALL, restateCensus,
  W, type Call,
} from "./inventory-fixture.ts";
import { check, trace } from "./listed-fixture.ts";
import { ask, basisItem, checkMatch, claimOf, itemsOf as decoded, type Claim, type Recipient } from "./question-fixture.ts";
import { answersOf, transport, type Verified } from "./reproduce-fixture.ts";
import { enc, graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, type Retained } from "./retain-fixture.ts";

const LEVELS = ["answer", "candidates", "basis", "replay"] as const;
type Level = (typeof LEVELS)[number];

/** Published in §58 and §54. */
const NEW = {
  answer: [367, "cc3bbd4adc0b224fff153d961a6cbdfd2c4aeacce6e3fe0d4bbe8eb029b5a16b"],
  candidates: [915, "1ef14eb0acddba0d70975f15660e551592c1b796fa2daa8a37a32c14522b3a58"],
  invocation: [121, "0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0"],
  evaluation: [996, "524d323acf5601680179b7ec6767f373be982dfcbe0339f133d94c5d7bf6fd0b"],
  basis: [1697, "34ab5755745efabd1af4b2ec04fa9782ea9b0891715ca9510ead17be7297b4bd"],
  replay: [98, "5c65045ed34feaa350ac5263ff18941e010eea50e16bd7660ff57a50bb39a5d2"],
} as const;
const OLD = {
  answer: [357, "61c9ad980e76406b0cee7eae67beb671c3dea68691e2a1510bfd6a44acf1e5ba"],
  candidates: [905, "fb8a46c5d8fdcb15ec1e81c3d5c733253854b7edfbf19e6e0c79dd2310167bd7"],
  invocation: [121, "0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0"],
  evaluation: [996, "b0d4cae71b5e8cf35afc8290611769e2ea8a6c7640419dc656bf1077f7b3e397"],
  basis: [1687, "72bcf28c8cbcab2fe2edd772be6011f47690bc06f95a263208a80ac7910398f1"],
  replay: [98, "8179b9b4669cae95bcfa771ab7ab43ffd2840eaad49b2039d819800c69049408"],
} as const;
const REPLAY_AT: Record<Level, string> = {
  answer: "12cea6a7cdcd0fe485dcf926673261d0a24bd49c3f0e868c7ad297c75e63185a",
  candidates: "b7129e2a75111872c4219d7ac53033bdbf68a7d244c97583ff24e2a89061b5ee",
  basis: "ecdcb4a56eb9016b2f4543a3e1e8bfbc47c76fb302c1edb3018415922e5718ea",
  replay: "5c65045ed34feaa350ac5263ff18941e010eea50e16bd7660ff57a50bb39a5d2",
};
const INVOCATION_AT: Record<Level, readonly [number, string]> = {
  answer: [121, "b091fd1f9e4a5c3246ce0beaa7677d60fe7d811adf6787298bc425d0ff5f31cb"],
  candidates: [125, "65798247ca3157f52f171b723aefce7edcfd0da0a743a534e705ad8443970dda"],
  basis: [120, "4dbaae15f0cff09fd7da37436d6172f4bdc87982cbdbac4e68f857c61de1f7f5"],
  replay: [121, "0f02e9487b1d2ebfae9dcb846310ae9de90162339591dbc2709b28cac13074c0"],
};
const STREAM = "02 00 01 00 01 00 01 05 00 01 01 00 01 01 00 00 02 01 00 01 03 01 01 01 04 01 00 02";

const GRAPH = graphOf(CENSUS, []);
const vary = changed("all");
const MODEL = { old: censusModel(), new: newCensus() } as const;
type Set2 = keyof typeof MODEL;
/** The hand claim of either evidence set at a level. */
const claimAt = (which: Set2, level: Level = "replay"): Claim => {
  const m = MODEL[which];
  const invocation = invocationHex({}, level);
  return claimOf(evaluationOf(invocation, "04", m.S, m.table), basisOf(m), invocation);
};
const recipient = (level: Level = "replay", o: CensusRun = {}): Recipient => ({ ...censusInputs(o), level });
const routes = (log: readonly unknown[], kind: string) => (log as Call[]).filter((c) => c.kind === kind).map((c) => c.route);
const rowsOf = (value: string) => arrayItems(arrayItems(value).at(-1)!);
const reportRow = (comp: Comp, text: string) => ar(tx(comp), tx("complete"), ALL_KEY, tx(text));

describe("§58: the changed evidence by hand", () => {
  test("two new bodies at the published Refs, each signed by its author; one statement about R in each observation", () => {
    assert.deepEqual([NEW_ALL.z.length, sha(NEW_ALL.z)], [198, "d12fb80b422d7d1a44199ea28db3ee441a0c610825a7291d68ae961103b81122"]);
    assert.deepEqual([NEW_ALL.o.length, sha(NEW_ALL.o)], [237, "19fe7c62c46fc53bbb869e95bb51af963ba7db9a3fa9da477918687cbcc6e6ba"]);
    assert.deepEqual([OLD_ALL.z.length, OLD_ALL.o.length], [198, 237]);
    // The same q and commitment, one octet apart.
    const [oldZ, newZ] = [hex(OLD_ALL.z), hex(NEW_ALL.z)];
    for (const z of [oldZ, newZ]) assert.ok(z.includes(Q_ALL.R) && z.includes(sha(allResp(HOLD.R))));
    const differs = [...unhex(newZ)].flatMap((x, i) => (x === unhex(oldZ)[i] ? [] : [[unhex(oldZ)[i], x]]));
    assert.deepEqual(differs, [[1, 0]]);
    // J's observation names just its own receipt. The two are alternatives, never combined.
    for (const [o, mine, other] of [[OLD_ALL.o, OLD_ALL.z, NEW_ALL.z], [NEW_ALL.o, NEW_ALL.z, OLD_ALL.z]] as const) {
      assert.ok(hex(o).includes(sha(mine)) && !hex(o).includes(sha(other)));
    }
    assert.equal(hex(NEW_ALL.o).includes(bs("60")), true, "identifier 60");
    // Each proof: 167 octets, its signer at 35, the Ref at 69 and an Ed25519 signature in the last 64.
    for (const [body, key] of [[NEW_ALL.z, K], [NEW_ALL.o, J]] as const) {
      const p = hex(author(body));
      assert.deepEqual([p.length / 2, p.slice(70, 134), p.slice(138, 202)], [167, key, sha(body)]);
      const spki = createPublicKey({ key: Buffer.from("302a300506032b6570032100" + key, "hex"), format: "der", type: "spki" });
      assert.ok(verifySignature(null, message(key, sha(body)), spki, unhex(p.slice(-128))));
    }
  });

  test("six items at the published sizes and digests, ten octets in each result; §54 as the control; the four proofs by signer then Ref", () => {
    for (const [which, published] of [["old", OLD], ["new", NEW]] as const) {
      const m = MODEL[which];
      const c = claimAt(which);
      assert.deepEqual({
        answer: sized(answerHex(m)), candidates: sized(candidatesHex(m)), invocation: sized(c.invocation), evaluation: sized(c.evaluation), basis: sized(c.basis),
        replay: sized(c.replay),
      }, published, which);
      assert.deepEqual(arrayItems(arrayItems(c.evaluation)[7]!), proofOrder(m.table).map(bs), `${which}: J's proofs before K's, each in Ref order`);
    }
    assert.equal(OTHER_TEXT.length - "none-observed".length, 10);
    assert.equal(streamHex(MODEL.new.positions), STREAM);
    // Exactly R's two authentications changed.
    const proofs = (w: Set2) => new Set(arrayItems(arrayItems(claimAt(w).evaluation)[7]!));
    const [before, after] = [proofs("old"), proofs("new")];
    assert.deepEqual([...after].filter((p) => !before.has(p)), [NEW_ALL.o, NEW_ALL.z].map((b) => bs(hex(author(b)))));
    assert.deepEqual([...before].filter((p) => !after.has(p)), [OLD_ALL.o, OLD_ALL.z].map((b) => bs(hex(author(b)))));
    // In the Basis only R's report and entry 1's qualification changed.
    const [x, y] = [arrayItems(claimAt("old").basis), arrayItems(claimAt("new").basis)];
    assert.deepEqual(x.flatMap((e, i) => (e === y[i] ? [] : [i])), [9, 10]);
    const [ex, ey] = [arrayItems(x[9]!), arrayItems(y[9]!)];
    assert.equal(ex[0], ey[0]);
    assert.deepEqual([arrayItems(ex[1]!)[4], arrayItems(ey[1]!)[4]], ["01", "00"]);
    // A name is outside the inventory. L's differs from R's in its source alone.
    assert.deepEqual([INVENTORY.L.length, INVENTORY.R], [INVENTORY.R.length, inventoryOf(Q_ALL.R)]);
    assert.notEqual(INVENTORY.L, INVENTORY.R);
  });
});

describe("§58 through each interface", () => {
  const outputs = (m: CensusModel) => {
    const [, , , , answer] = arrayItems(answerHex(m));
    return arrayItems(arrayItems(answer!)[1]!);
  };
  function checkRun(run: ProgramRun, m: CensusModel, form: "answer" | "candidates") {
    // The local run knows the designation at every level. The Answer item below does not disclose it.
    assert.deepEqual(runObserved(run), { level: form, answer: ["catalog", "reports"], candidates: ["headers"] });
    assert.deepEqual(runResults(run).map((r) => arrayItems(enc(r.value)).at(-1)), outputs(m));
  }
  const CALLS: Call[] = (["L", "R"] as const).flatMap((c) => [{ route: c, kind: "pins", arg: Q_ALL[c] } as Call]);

  for (const which of ["old", "new"] as const) {
    test(`${which === "old" ? "§54's evidence" : "the changed evidence"}: Answer and Candidates run directly, Basis at Basis and Replay at Replay`, () => {
      const m = MODEL[which];
      const o: CensusRun = which === "old" ? {} : { vary };
      const evidence = m.table.map(evidenceOf);
      const lookups = m.table.flatMap((e, i) => [evidence[i]!.o, evidence[i]!.z].map((b) => ({ route: e.comp, kind: "lookup", arg: sha(b) }) as Call));
      const callbacks = [...CALLS, ...lookups, ...CALLS.map((c) => ({ ...c, kind: "answer" }) as Call)];
      const decision = (d: Decision, level: Level, records: boolean) => assert.deepEqual(d, {
        kind: "execution", path: [], pin: sha(CENSUS), selection: ["catalog", "reports"], level, candidates: ["headers"], batch: true, publications: [],
        ...(records ? { recordCalls: true } : {}),
      });
      for (const level of ["answer", "candidates"] as const) {
        const i = censusInputs(o);
        const log: unknown[] = [];
        const seen: Decision[] = [];
        const r = runCalls(i.selection(), i.args() as never, i.answers, i.candidates!, level, true, null, i.table(log) as never, i.assignments as never, [],
          (d) => (seen.push(d), true));
        assert.ok(r.outcome.ok, refusal(r.outcome));
        decision(seen[0]!, level, true);
        checkRun(r.outcome.run, m, level);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), level === "answer" ? answerHex(m) : candidatesHex(m));
        assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic!))), invocationHex({}, level));
        assert.deepEqual(log, callbacks);
      }
      const i = censusInputs(o);
      const log: unknown[] = [];
      const seen: Decision[] = [];
      const b = runBasis(i.selection(), i.args() as never, i.answers, i.candidates!, "basis", true, null, i.table(log) as never, i.assignments as never, [],
        (d) => (seen.push(d), true));
      assert.ok(b.outcome.ok, refusal(b.outcome));
      decision(seen[0]!, "basis", false);
      checkRun(b.outcome.run, m, "candidates");
      assert.equal(hex(resultBytes(encodeObservation(b.outcome.observation))), candidatesHex(m));
      const p = censusRun(o);
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      decision(p.seen[0]!, "replay", false);
      checkRun(p.r.outcome.run, m, "candidates");
      const claim = claimAt(which);
      assert.deepEqual({ ...itemsOf(p) }, {
        answer: answerHex(m), candidates: candidatesHex(m), invocation: claim.invocation, evaluation: claim.evaluation, basis: claim.basis, replay: claim.replay,
      });
      assert.deepEqual([hex(basisBytes(b.basis!)), hex(basisBytes(p.r.basis!))], [claim.basis, claim.basis], "one Basis at both levels");
      assert.deepEqual([log, p.log], [callbacks, callbacks]);
    });
  }

  test("each level's question binds on its own and matches its claim, at the published Invocation and Replay digests", () => {
    for (const level of LEVELS) {
      const i = recipient(level);
      const b = bindRoot(i.selection(), i.args() as never, i.answers, i.candidates!, level, true, null, i.table([]) as never, i.assignments as never, [],
        () => true, new RootWork());
      assert.ok(b.ok);
      const claim = claimAt("new", level);
      assert.equal(hex(rootBindingBytes(b.binding)), claim.invocation, level);
      assert.deepEqual([sized(claim.invocation), sha(claim.replay)], [INVOCATION_AT[level], REPLAY_AT[level]], level);
      const items = decoded(claim);
      checkMatch(ask(items, i), items, claim, { columns: [0, 1], requests: [{ revision: 0, q: Q_ALL.L }, { revision: 1, q: Q_ALL.R }] });
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Offline

const succeeds = (v: Verified, what?: string) =>
  assert.deepEqual([v.r.ok, v.meter.verified, v.meter.executions, answersOf(v.log)], [true, 1, 1, [0, 1]], what);
/** The question bound and matched, and the recipient's own roster differs: no body, no execution. */
function failsAtRoster(v: Verified, what?: string) {
  const m = v.meter;
  assert.deepEqual([v.r.ok, m.question.root.matches, m.listings, m.executions, m.comparisons], [false, 1, 1, 0, 0], what);
  assert.ok(v.log.length > 0 && v.log.every(([k]) => k === "roster"), what);
}

describe("§58 offline", () => {
  test("each claim verifies only at its own level; another level stops at the root before any evidence", () => {
    for (const level of LEVELS) {
      const claim = claimAt("new", level);
      for (const chosen of LEVELS) {
        const v = offline(claim, recipient(chosen), { vary });
        const what = `${level} under ${chosen}`;
        if (chosen === level) succeeds(v, what);
        else assert.deepEqual([v.r.ok, v.meter.question.root.matches, v.meter.listings, v.meter.executions, v.log], [false, 0, 0, 0, []], what);
      }
    }
  });

  test("the matching pin alone decides: with both evidence sets and all proofs supplied, either swapped pin fails at the roster", () => {
    const seen: string[] = [];
    for (const level of LEVELS) {
      for (const which of ["old", "new"] as const) {
        const claim = claimAt(which, level);
        const [mine, other] = which === "old" ? [bothHeld(), bothHeld(vary)] : [bothHeld(vary), bothHeld()];
        succeeds(offline(claim, recipient(level), { vary: mine }), `${which} at ${level}`);
        const v = offline(claim, recipient(level), { vary: other });
        failsAtRoster(v, `${which} at ${level} under the other pin`);
        seen.push(JSON.stringify(v.log));
      }
    }
    // Only the roster differed: every failure asked the same two questions.
    assert.deepEqual(seen, seen.map(() => JSON.stringify([["roster", 0, Q_ALL.L], ["roster", 1, Q_ALL.R]])));
  });

  test("a fresh run with both evidence sets held follows its pin: the report, observation and receipt are that pin's", () => {
    for (const which of ["old", "new"] as const) {
      const p = censusRun({ vary: bothHeld(which === "new" ? vary : undefined) });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      assert.equal(itemsOf(p).replay, claimAt(which).replay);
      const ev = which === "new" ? NEW_ALL : OLD_ALL;
      assert.deepEqual((p.log as Call[]).filter((c) => c.route === "R" && c.kind === "lookup").map((c) => c.arg), [sha(ev.o), sha(ev.z)]);
    }
  });

  test("without the batch grant: invalid-binding at slots[0] at every level before either source; the recipient's own denial stops before evidence", () => {
    for (const level of LEVELS) {
      const i = censusInputs({ vary });
      const log: unknown[] = [];
      const args = [i.selection(), i.args() as never, i.answers, i.candidates!] as const;
      const rest = [false, null, i.table(log) as never, i.assignments as never, [], () => true] as const;
      if (level === "answer" || level === "candidates") {
        const r = runCalls(...args, level, ...rest);
        assert.deepEqual([refusal(r.outcome), r.diagnostic], ['invalid-binding [["slots",0]]', null]);
      } else if (level === "basis") {
        const r = runBasis(...args, level, ...rest);
        assert.deepEqual([refusal(r.outcome), r.basis], ['invalid-binding [["slots",0]]', null]);
      } else {
        const p = censusRun({ vary, batch: false });
        assert.deepEqual([refusal(p.r.outcome), p.r.basis, p.r.record, p.log], ['invalid-binding [["slots",0]]', null, null, []]);
      }
      assert.deepEqual(log, [], level);
      // The claim's own Invocation records a grant. It authorizes nobody else.
      const claim = claimAt("new", level);
      const v = offline(claim, recipient(level, { batch: false }), { vary });
      const m = v.meter;
      assert.deepEqual([v.r.ok, m.question.refusals, m.question.root.matches, m.listings, m.executions, v.log], [false, 1, 0, 0, 0, []], level);
      succeeds(offline(claim, recipient(level), { vary }));
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: links from each output

const COMPS = ["L", "R"] as const;
const textOf = (which: Set2, c: Comp) => (which === "new" && c === "R" ? OTHER_TEXT : "none-observed");
const evidence = (which: Set2, c: Comp) => evidenceOf(MODEL[which].table.find((e) => e.comp === c)!);

function followRun(p: Retained, links: BasisLinks, run: ProgramRun, which: Set2) {
  const m = MODEL[which];
  const shared = runShared(run);
  const pr = runProbe(run, 0);
  // Each report: probe demand, component, q, table entry and signed evidence.
  const reports = runResults(run).find((r) => r.label === "reports")!;
  rowsOf(enc(reports.value)).forEach((got, u) => {
    const l = reportAt(pr.reports, u);
    const c = COMPS[l.component]!;
    assert.deepEqual([pr.names[l.component], l.key, l.demand], [c, 0, l.component]);
    assert.equal(got, reportRow(c, textOf(which, c)));
    const d = demandAt(pr.demands, l.demand);
    assert.deepEqual([d.mode, "response" in d], ["probe", false], "a probe carries no rows");
    assert.equal(hex(encodeRequest(d.request)), Q_ALL[c]);
    const cov = inspectCoverage(d.coverage);
    assert.deepEqual([cov.disposition, cov.qualification, hex(cov.digest!)], ["complete", which === "new" && c === "R" ? 0 : 1, sha(allResp(HOLD[c]))]);
    const [ev, x] = [evidence(which, c), cov.issuers[0]!];
    assert.deepEqual([cov.issuers.length, hex(x.issuer), hex(x.observer), hex(x.observation.bytes), hex(x.receipt!.bytes)], [1, K, J, hex(ev.o), hex(ev.z)]);
    const e = sharedEntry(shared, 0, "probe", l.demand);
    const t = linkPosition(links, e);
    assert.deepEqual([t, linkEntry(links, t)], [l.component, e]);
    assert.deepEqual(sharedUses(shared, e), [{ step: 0, kind: "probe", demand: l.demand }, { step: 1, kind: "read", demand: l.demand }]);
    const q = basisRequest(p.r.basis!, t);
    assert.deepEqual([q.name, q.qualification, q.issuers.map((i) => [hex(i.key), i.spoke])], [c, cov.qualification, [[K, true]]]);
  });
  // Each catalog row: Header, strict demand, component row and the body that supports it.
  const catalog = runResults(run).find((r) => r.label === "catalog")!;
  const fetch = runInstanceInstruction(run, 0, 1);
  const refs = runInstanceInstruction(run, 0, 2);
  assert.ok(fetch.executed && fetch.read !== null && refs.executed && refs.operation !== null);
  const pl = refs.operation.links();
  assert.ok(pl.kind === "project");
  const headers = rowsOf(enc(fetch.value));
  const letters = rowsOf(enc(catalog.value)).map((got, row) => {
    const t = m.catalog[row]!.t;
    assert.equal(got, ar(bs(W.ref[t]!)));
    const [producer] = pl.contributors[row]!;
    assert.equal(headers[producer!], ar(ALL_KEY, headerHex(t)));
    const copies = contributorsAt(fetch.read!, producer!);
    assert.deepEqual(copies.map((c) => [c.demand, c.row]), m.headers[producer!]!.copies);
    for (const c of copies) {
      const f = sharedEntryFields(shared, sharedEntry(shared, 1, "read", c.demand));
      const comp = COMPS[c.demand]!;
      assert.ok(f.demand.mode === "strict");
      assert.equal(f.name, comp);
      const resp = inspectResponse(f.demand.response);
      assert.deepEqual([hex(resp.bytes), hex(encodeRequest(resp.request))], [allResp(HOLD[comp]), Q_ALL[comp]]);
      assert.equal(rowsOf(hex(resp.bytes))[c.row], headers[producer!]);
      const body = rowEvidence(f.demand.response, c.row);
      assert.deepEqual([hex(body.ref), hex(body.body)], [W.ref[t], hex(W.body[t]!)]);
    }
    return t;
  });
  assert.deepEqual(letters, ["g", "a", "f", "j", "h"]);
}

function followCalculation(calc: BasisCalculation, basis: string, which: Set2) {
  const m = MODEL[which];
  const probe = calculationProbe(calc, 0);
  // The recipient's own delivered bodies support each row: a Basis carries none.
  const stores = storesAt("04", unavailableAt("04"), which === "new" ? vary : undefined);
  const delivered = transport([stores.L, stores.R], ["L", "R"], claimAt(which).evaluation);
  const reports = calculationInstruction(calc, 0, 0);
  assert.ok(reports.executed && reports.operation === "probe");
  rowsOf(enc(reports.value)).forEach((got, u) => {
    const l = calculationProbeReport(calc, 0, u);
    const x = calculationProbeUse(calc, l.use);
    const c = COMPS[x.component]!;
    assert.deepEqual([l.use - probe.first, x.probe, x.key, x.report, x.form], [u, 0, 0, u, "rows"]);
    assert.equal(got, reportRow(c, textOf(which, c)));
    const q = calculationQuestion(calc, x.entry);
    assert.deepEqual([x.entry, q.name, hex(q.source), hex(q.boundary), q.index, q.at], [u, c, HOLD[c].source, "01", "all", null]);
    const listed = basisRequest(basisItem(basis), x.entry);
    assert.deepEqual([listed.name, listed.qualification], [c, which === "new" && c === "R" ? 0 : 1]);
    assert.ok(listed.response.form === "rows");
    assert.equal(hex(listed.response.commitment), sha(allResp(HOLD[c])));
  });
  const refs = calculationInstruction(calc, 0, 2);
  assert.ok(refs.executed && refs.operation === "project");
  const pl = refs.run.links();
  assert.ok(pl.kind === "project");
  const read = calculationRead(calc, 0);
  const headers = rowsOf(enc(read.value));
  rowsOf(enc(refs.value)).forEach((got, row) => {
    const t = m.catalog[row]!.t;
    assert.equal(got, ar(bs(W.ref[t]!)));
    const [producer] = pl.contributors[row]!;
    assert.equal(headers[producer!], ar(ALL_KEY, headerHex(t)));
    for (const c of calculationContributors(calc, 0, producer!)) {
      const use = calculationUse(calc, c.use);
      const comp = COMPS[use.component]!;
      assert.deepEqual([[c.use - read.first, c.row]], m.headers[producer!]!.copies);
      const listed = basisRequest(basisItem(basis), use.entry);
      assert.ok(listed.name === comp && listed.response.form === "rows");
      assert.equal(rowsOf(enc(listed.response.rows))[c.row], headers[producer!]);
      const held = delivered.held(use.entry);
      assert.equal(hex(held.response!), allResp(HOLD[comp]));
      assert.deepEqual(held.candidates.map(hex), allBodies(HOLD[comp]).map(hex));
      assert.deepEqual([sha(held.candidates[c.row]!), hex(held.candidates[c.row]!)], [W.ref[t], hex(W.body[t]!)]);
    }
  });
}

describe("§58 followed from each output", () => {
  for (const which of ["old", "new"] as const) {
    const title = which === "old" ? "§54's evidence" : "the changed evidence";
    const run = () => {
      const p = censusRun(which === "old" ? {} : { vary });
      assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
      return p;
    };
    test(`${title} on execution: reports to probe, component, q and entry; catalog rows to Header, strict use, row and body; §54's stream`, () => {
      const p = run();
      assert.ok(p.r.outcome.ok);
      followRun(p, p.r.links!, p.r.outcome.run, which);
      assert.equal(streamHex(runCensusPositions(p.r.outcome.run, p.r.links!)), STREAM);
      assert.equal(routes(p.log, "answer").join(), "L,R");
    });
    test(`${title} after transport: the same paths on a calculation and the signed bodies behind both entries`, () => {
      const claim = claimAt(which);
      const calc = calculated(claim.basis, GRAPH);
      followCalculation(calc, claim.basis, which);
      assert.equal(streamHex(calcCensusPositions(calc)), STREAM);
      // The listed check links each entry to its bodies and each authentication to its body, both ways.
      const a = ask(decoded(claim), recipient());
      assert.ok(a.r.ok);
      const stores = storesAt("04", unavailableAt("04"), which === "new" ? vary : undefined);
      const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
      const l = check(a.r.description, t.rosters, { get: t.bodies });
      assert.ok(l.r.ok);
      const evs = COMPS.map((c) => evidence(which, c));
      trace(l.r.description, a.r.description, COMPS.map((c, i) => ({
        disposition: "complete", qualification: which === "new" && c === "R" ? 0 : 1, digest: sha(allResp(HOLD[c])),
        issuers: [{ issuer: K, observer: J, observation: sha(evs[i]!.o), receipt: sha(evs[i]!.z) }],
      })), new Map(evs.flatMap((e) => [e.o, e.z]).map((b) => [sha(b), b])));
      const items = decoded(claim);
      assert.deepEqual([0, 1, 2, 3].map((i) => hex(evaluationAuthentication(items.evaluation, i).proof)), proofOrder(MODEL[which].table));
    });
  }
});

describe("§58: the two Census Basis edits", () => {
  test("the original Evaluation with the new Basis: calculation gives the new reports; verification fails at the Basis comparison", () => {
    const old = claimAt("old");
    const edited = claimOf(old.evaluation, claimAt("new").basis, old.invocation);
    assert.equal(edited.replay, handReplay(old.evaluation, claimAt("new").basis), "a fresh Replay address");
    followCalculation(calculated(edited.basis, GRAPH), edited.basis, "new");
    const v = offline(edited, recipient());
    assert.deepEqual([v.r.ok, v.meter.executions, v.meter.verified, v.meter.comparisons], [false, 1, 0, 2]);
    // The changed pin does not rescue it: the claimed Evaluation names the original observation.
    failsAtRoster(offline(edited, recipient(), { vary: bothHeld(vary) }));
    succeeds(offline(old, recipient()));
  });
  test("the table qualification alone, or the report alone: calculation fails, and so does verification under either pin", () => {
    const m = MODEL.old;
    const old = claimAt("old");
    for (const basis of [basisOf(restateCensus(m, { reports: false })), basisOf(restateCensus(m, { table: false }))]) {
      assert.ok(basis !== old.basis && basis !== claimAt("new").basis);
      assert.equal(stage(basis, GRAPH), "fail");
      for (const which of ["old", "new"] as const) {
        const c = claimAt(which);
        const v = offline(claimOf(c.evaluation, basis, c.invocation), recipient(), which === "new" ? { vary } : {});
        assert.deepEqual([v.r.ok, v.meter.executions, v.meter.comparisons], [false, 1, 2], which);
      }
    }
    for (const which of ["old", "new"] as const) assert.equal(stage(claimAt(which).basis, GRAPH), "pass");
    assert.equal(ALL_CHANGED.qual, "00");
  });
});
