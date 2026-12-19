// Slice 3.51 (docs/alg2/3-51-program-means.md), evidence 1: Tally of vectors/alg2/replay.md §26. Every
// summary row, group, term, total and mean below comes from the exact hand model of ./tally-fixture.ts,
// written from §26 and §24's table before any witness call; the six item digests, the level table and
// the six concatenations are the published figures. Each run is inspected on execution and again on
// the calculation of its own Basis after the items travel as bytes, and each report verifies offline
// with no store at all.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { calculationArgument, calculationInstruction } from "../src/calculation.ts";
import { runCandidate, runInstruction, runResults, type ProgramGraph } from "../src/program.ts";
import type { OperationLinks, SummaryRun } from "../src/value.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { ar, bs, claimOfItems, enc, itemsOf, keyP, OFFERS, sized, tx, type Items6 } from "./prefer-fixture.ts";
import {
  argsOf, CREDITS, MEAN_T, model, numP, q, qadd, qdiv, qeq, qmul, show, TALLY, TALLY_BYTES, TALLY_FILE, TALLY_OCTETS, TALLY_PIN, tallyRun,
  verifyTally, sha, type Model, type MeanRow, type Q, type TallyRun,
} from "./tally-fixture.ts";
import type { Req } from "./prefer-fixture.ts";

const CONCATENATIONS = {
  answer: [30, 20600, "a90bca22626eb6d58a5d7a05cc131a6120fb29cc1fed9889219dece9913ba315"],
  candidates: [56, 58544, "dd01c243bd3130441acf5d9cc335160dd977273367c9e55357165341bb0f5ecf"],
  invocation: [96, 37760, "0c5ef434dcf7085e081926c1484145f62096543c3da24ece4219c559056dd9f8"],
  evaluation: [96, 7296, "91c2ea818cf10f78136aa477c5c196f9988b3352ee3db4b4ccb8f33dae110fe5"],
  basis: [96, 91216, "0399f1713261f6106bd269034304d9a54ecc0910d4b8c5eccb635d85936cd9f2"],
  replay: [96, 9408, "6397cba72b2f7c9d5f850f0213a6078598519bf06d24f8621284aa55878b751a"],
} as const;
const T_ITEMS = {
  answer: [221, "c9e89de80296fb17b77829f8506458fa38ddb77e230b6c1c34ef96752964fd44"],
  candidates: [834, "1d4038c3cfbf241097dfa024f144a7fac98475b15d4bf63833cc79a64410cb42"],
  invocation: [570, "f5800e44e1a727aabf45198b61fa8a8f3a825348224bfec3e09be4846e02ab19"],
  evaluation: [76, "a68df34732df3b91cbb7d3173174ccdf460714e8521e6d569c2da16a73f7405a"],
  basis: [1351, "c0b736d5953a778b10f26ae87924641ec7bcb01650d9486c41125ab8c0876d23"],
  replay: [98, "b35236deac328b06b8ca9e3cc78af816f585e259986b004e9819b059f102e8f4"],
} as const;
const LEVELS = {
  answer: ["007a8147a6ba382bdc173dc7f36f473055fe8d5b330534e60e06a44df889e992", "a2db2b5988094804816a3826bf6bb21b22fe0ded8b84564ed3035535a702f9f0"],
  candidates: ["7fa86d71768b82b9681ab3f7be0708b5595686045f56d90b6974927c48c00dcc", "31546eacec5fc13656eae62e54dea77d7a3c1efca76d65d87f173aa08e1b022d"],
  basis: ["b2643d1b7fc9eb143abe43b880b4a1b6e1171d3c660db5d6bbe7185b43950c65", "f18549afdc9c40c5068c5693a9c839cbf720e0aa46a7ff0bcba44c13559eaeb2"],
  replay: ["f5800e44e1a727aabf45198b61fa8a8f3a825348224bfec3e09be4846e02ab19", "b35236deac328b06b8ca9e3cc78af816f585e259986b004e9819b059f102e8f4"],
} as const;
type Level = keyof typeof LEVELS;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** §26's run order: requests {}, {t}, {z}, {t,z}; masks 0–7; credits 1, 1/2, 1 + 2⁻⁶⁰. */
const RUNS: TallyRun[] = [];
for (const requests of [[], ["t"], ["z"], ["t", "z"]] as Req[][]) {
  for (let mask = 0; mask < 8; mask += 1) for (const credit of CREDITS) RUNS.push({ requests, mask, credit });
}
const FINAL: TallyRun = { requests: ["t"], mask: 7, credit: CREDITS[0]! };
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(TALLY, []));

/** Check one SummaryRun (execution or calculation) against one modelled summary: rows, requests, groups and numeric visits. */
function inspect(run: SummaryRun, rows: readonly MeanRow[], what: string) {
  assert.equal(run.resultSize, rows.length, what);
  assert.deepEqual(run.reducerTags(), ["sum", "count", "mean"], what);
  assert.deepEqual(run.reducers(), ["total", "n", "avg"], what);
  rows.forEach((b, j) => {
    assert.equal(run.request(j), b.request, `${what} row ${j}`);
    assert.deepEqual(run.group(j), b.group, `${what} row ${j}`);
  });
  // Two numeric fields visit every participating row once each.
  const s = rows.reduce((t, b) => t + b.group.length, 0);
  assert.equal(run.numericVisits(), 2 * s, `${what} visits`);
}
/** Check distinct's project links against the model's producers. */
function inspectDistinct(links: OperationLinks, m: Model, what: string) {
  assert.ok(links.kind === "project", what);
  assert.deepEqual(links.contributors, m.distinct.map((d) => d.producers), what);
}

describe("§26: Tally, rebuilt", () => {
  test("the notation encodes to exactly tally.cbor: 1,092 octets and the published pin", () => {
    assert.deepEqual([TALLY_BYTES.length, sha(TALLY_FILE)], [TALLY_OCTETS, TALLY_PIN]);
    assert.equal(TALLY, TALLY_FILE);
  });
  test("the hand model reproduces §26's prose and the closed form a×c − b over n = a + b", () => {
    const m = model(FINAL);
    const row = (r: MeanRow) => [show(r.avg), r.key, r.group.length, show(r.total), r.group];
    assert.deepEqual(m.mappings.rows.map(row), [["Some(1/3)", "t", 3, "Some(1)", [0, 1, 2]]]);
    assert.deepEqual(m.sources.rows.map(row), [["Some(0)", "t", 2, "Some(0)", [0, 1]]]);
    assert.deepEqual(m.distinct.map((d) => [d.source, d.producers]), [["e", [0, 2]], ["s", [1]]]);
    // Mask 3: both outputs equal that sources row; e has one producer. Mask 6: the ship is p at 1.
    const three = model({ ...FINAL, mask: 3 });
    assert.equal(three.mappings.hex, m.sources.hex);
    assert.equal(three.sources.hex, m.sources.hex);
    assert.deepEqual(three.distinct.map((d) => d.producers), [[0], [1]]);
    const six = model({ ...FINAL, mask: 6 });
    assert.equal(six.answer, three.answer);
    assert.notEqual(six.candidates, three.candidates);
    assert.deepEqual(six.distinct.map((d) => [d.source, d.producers]), [["e", [1]], ["s", [0]]]);
    // The closed form at t for every mask and credit.
    for (let mask = 0; mask < 8; mask += 1) {
      for (const c of CREDITS) {
        const x = model({ requests: ["t"], mask, credit: c });
        const u = (mask & 1) + ((mask >> 2) & 1);
        const b = (mask >> 1) & 1;
        for (const [rows, a] of [[x.mappings.rows, u], [x.sources.rows, Math.min(u, 1)]] as const) {
          const r = rows[0]!;
          const n = a + b;
          assert.equal(r.group.length, n);
          if (n === 0) assert.deepEqual([r.total, r.avg], [null, null]);
          else {
            const total = qadd(qmul(c, BigInt(a)), q(-b));
            assert.ok(qeq(r.total!, total) && qeq(r.avg!, qdiv(total, BigInt(n))));
          }
        }
      }
    }
    // Mask 7 at the last credit: the sources mean is exactly 1/2⁶¹; with the credit rounded to binary64 it would tie.
    const last = model({ ...FINAL, credit: CREDITS[2]! });
    assert.ok(qeq(last.sources.rows[0]!.avg!, q(1, 1n << 61n)));
    assert.equal(1 + 2 ** -60, 1);
    assert.ok(qeq(model({ ...FINAL, credit: q(1 + 2 ** -60) }).sources.rows[0]!.avg!, q(0)));
    assert.deepEqual([show(last.mappings.rows[0]!.total), show(last.mappings.rows[0]!.avg)],
      [show(q((1n << 59n) + 1n, 1n << 59n)), show(q((1n << 59n) + 1n, 3n << 59n))]);
    // Credit 1/2: mappings ties at zero, sources mean −1/4.
    const half = model({ ...FINAL, credit: CREDITS[1]! });
    assert.deepEqual([show(half.mappings.rows[0]!.avg), show(half.sources.rows[0]!.avg), show(half.sources.rows[0]!.total)],
      ["Some(0)", "Some(-1/4)", "Some(-1/2)"]);
    // Requested z rows have no terms; with both keys and any offer z sorts first, otherwise t does.
    const both = model({ requests: ["t", "z"], mask: 2 });
    assert.deepEqual(both.mappings.rows.map((r) => [r.key, r.request, show(r.avg)]), [["z", 1, "None"], ["t", 0, "Some(-1)"]]);
    assert.deepEqual(model({ requests: ["t", "z"], mask: 0 }).sources.rows.map((r) => r.key), ["t", "z"]);
    // No requests: two empty output sets.
    const none = model({ requests: [], mask: 7 });
    assert.deepEqual([none.mappings.rows.length, none.sources.rows.length], [0, 0]);
  });
});

function checkReport(o: TallyRun, n: number | string): Items6 {
  const m = model(o);
  const p = tallyRun(o);
  const x = itemsOf(p);
  assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], `run ${n}`);
  assert.ok(p.r.outcome.ok);
  const run = p.r.outcome.run;
  assert.deepEqual(runResults(run).map((r) => enc(r.value)), [m.mappings.hex, m.sources.hex], `run ${n}`);
  assert.deepEqual([enc(runCandidate(run, 0).value), enc(runCandidate(run, 1).value)], [m.offersHex, m.distinctHex], `run ${n}`);
  const d = runInstruction(run, 0);
  const bm = runInstruction(run, 1);
  const bs_ = runInstruction(run, 2);
  assert.ok(d.executed && bm.executed && bs_.executed && bm.summary !== null && bs_.summary !== null);
  inspectDistinct(d.operation!.links(), m, `run ${n}`);
  inspect(bm.summary, m.mappings.rows, `run ${n} byMapping`);
  inspect(bs_.summary, m.sources.rows, `run ${n} bySource`);
  // The calculation of the Basis alone, after the bytes travel.
  const calc = calculated(x.basis, GRAPH());
  const c0 = calculationInstruction(calc, 0, 0);
  const c1 = calculationInstruction(calc, 0, 1);
  const c2 = calculationInstruction(calc, 0, 2);
  assert.ok(c0.executed && c0.operation === "project" && c1.executed && c1.operation === "summarize" && c2.executed && c2.operation === "summarize");
  assert.deepEqual([enc(c0.value), enc(c1.value), enc(c2.value)], [m.distinctHex, m.mappings.hex, m.sources.hex], `Basis ${n}`);
  inspectDistinct(c0.run.links(), m, `Basis ${n}`);
  inspect(c1.run, m.mappings.rows, `Basis ${n} byMapping`);
  inspect(c2.run, m.sources.rows, `Basis ${n} bySource`);
  // Every Basis binds all three arguments, even with no requests or no offers.
  assert.deepEqual([0, 1, 2].map((k) => calculationArgument(calc, 0, k).present), [true, true, true], `run ${n}`);
  assert.equal(verifyTally(claimOfItems(x), o).r.ok, true, `run ${n} verifies`);
  return x;
}

test("two verdicts from one source survive projection and the two summaries sort their groups differently", () => {
  // Supplied offers only. At z, m says ship and p says block about e. They tie there.
  // At t, m and p agree. Keeping both puts t above z by mean, while projection leaves two ties.
  const o: TallyRun = {
    requests: ["t", "z"],
    offers: [...OFFERS, { ...OFFERS[0]!, at: "z" }, { ...OFFERS[2]!, at: "z", value: "block" }],
  };
  const m = model(o);
  const group = (r: MeanRow) => [r.key, show(r.avg), r.group];
  assert.deepEqual(m.mappings.rows.map(group), [["z", "Some(0)", [3, 4]], ["t", "Some(1/3)", [0, 1, 2]]]);
  assert.deepEqual(m.sources.rows.map(group), [["t", "Some(0)", [0, 1]], ["z", "Some(0)", [2, 3]]]);
  // Block sorts before ship within the same key and source.
  assert.deepEqual(m.distinct.map((d) => d.producers), [[0, 2], [1], [4], [3]]);
  checkReport(o, "two verdicts");
});

describe("§26: all 96 reports", () => {
  test("each run: the model's rows, groups, producers and visits on execution and on its calculated Basis; the six concatenations; each verifies offline", () => {
    const items = RUNS.map(checkReport);
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
  });

  test("t, mask 7, credit 1: the six published items; masks 3 and 6 agree at Answer and differ at Candidates", () => {
    const x = itemsOf(tallyRun(FINAL));
    for (const k of Object.keys(T_ITEMS) as (keyof typeof T_ITEMS)[]) assert.deepEqual(sized(x[k]), T_ITEMS[k], k);
    const three = itemsOf(tallyRun({ ...FINAL, mask: 3 }));
    const six = itemsOf(tallyRun({ ...FINAL, mask: 6 }));
    assert.equal(three.answer, six.answer);
    assert.notEqual(three.candidates, six.candidates);
    // At mask 3 both outputs equal the mask 7 sources row.
    assert.equal(three.answer, model({ ...FINAL, mask: 3 }).answer);
  });

  test("source terms trace through distinct to every offer: e to m and p at mask 7, to m alone at mask 3", () => {
    for (const [mask, expected] of [[7, [[0, 2], [1]]], [3, [[0], [1]]]] as const) {
      const p = tallyRun({ ...FINAL, mask });
      assert.ok(p.r.outcome.ok);
      const run = p.r.outcome.run;
      const calc = calculated(itemsOf(p).basis, GRAPH());
      const c0 = calculationInstruction(calc, 0, 0);
      const c2 = calculationInstruction(calc, 0, 2);
      assert.ok(c0.executed && c0.operation === "project" && c2.executed && c2.operation === "summarize");
      const r0 = runInstruction(run, 0);
      const r2 = runInstruction(run, 2);
      assert.ok(r0.executed && r2.executed);
      const paths: [OperationLinks, SummaryRun][] = [[r0.operation!.links(), r2.summary!], [c0.run.links(), c2.run]];
      for (const [proj, src] of paths) {
        assert.ok(proj.kind === "project");
        // One output row; its group is distinct's [0, 1]; each member follows to all of its offers.
        const traced = src.group(0).map((g) => proj.contributors[g]!);
        assert.deepEqual(traced, expected);
      }
    }
  });
});

describe("§26: the levels", () => {
  const invocationAt = (invocation: string, level: Level) => {
    const it = arrayItems(invocation);
    assert.equal(it[8], tx("replay"));
    it[8] = tx(level);
    return ar(...it);
  };
  test("only the level changes: each level's digests on the same Basis; each verifies at its own level only", () => {
    const x = itemsOf(tallyRun(FINAL));
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const invocation = invocationAt(x.invocation, level);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        assert.equal(verifyTally(claim, { ...FINAL, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });
  test("the actual Answer and Candidates runs give the model's independent bytes", () => {
    for (const credit of CREDITS) {
      const o = { ...FINAL, credit };
      const m = model(o);
      for (const level of ["answer", "candidates"] as const) {
        const r = runCalls(selectionOf(TALLY, []), argsOf(o), ["mappings", "sources"], ["eligible", "evidence"], level, false, null, [], [], [], () => true);
        assert.ok(r.outcome.ok);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), level === "answer" ? m.answer : m.candidates, `${show(credit)} ${level}`);
      }
    }
  });
});

describe("§26: edited reports fail", () => {
  /** The answers pair [record type, [mappings, sources]] of a Basis, each a single t row rebuilt by hand. */
  const withAnswers = (basis: string, mappings: readonly [Q | null, number, Q | null], sources: readonly [Q | null, number, Q | null]) => {
    const items = arrayItems(basis);
    const [type] = arrayItems(items[10]!);
    const opt = (x: Q | null) => (x === null ? ar() : ar(numP(x)));
    const rowP = ([avg, n, total]: readonly [Q | null, number, Q | null]) => ar(opt(avg), keyP("t"), numP(q(n)), opt(total));
    items[10] = ar(type!, ar(ar(rowP(mappings)), ar(rowP(sources))));
    return ar(...items);
  };
  test("the hand rows reproduce the original Basis; a changed total, a changed denominator and Some(0) as None each fail calculation and verification", () => {
    const x = itemsOf(tallyRun(FINAL));
    // The answers type is the record of both outputs, each MEAN_T.
    assert.ok(arrayItems(arrayItems(x.basis)[10]!)[0]!.includes(MEAN_T.slice(2)));
    const ORIGINAL_M = [q(1, 3), 3, q(1)] as const;
    const ORIGINAL_S = [q(0), 2, q(0)] as const;
    assert.equal(withAnswers(x.basis, ORIGINAL_M, ORIGINAL_S), x.basis);
    for (const [what, edited] of [
      ["mappings total 2", withAnswers(x.basis, [q(1, 3), 3, q(2)], ORIGINAL_S)],
      ["mappings denominator 4", withAnswers(x.basis, [q(1, 4), 3, q(1)], ORIGINAL_S)],
      ["sources avg None", withAnswers(x.basis, ORIGINAL_M, [null, 2, q(0)])],
      ["sources total None", withAnswers(x.basis, ORIGINAL_M, [q(0), 2, null])],
    ] as const) {
      assert.notEqual(sha(edited), sha(x.basis), what);
      assert.equal(stage(edited, GRAPH()), "fail", what);
      const claim = claimOf(x.evaluation, edited, x.invocation);
      assert.notEqual(sha(claim.replay), sha(x.replay), what);
      assert.equal(verifyTally(claim, FINAL).r.ok, false, what);
    }
  });
  test("an idle-looking Basis (no requests, no offers) still binds credit; without it the inputs are rejected and the report fails", () => {
    for (const o of [{ requests: [], mask: 0, credit: CREDITS[0]! }, { requests: ["z"], mask: 7, credit: CREDITS[2]! }] as TallyRun[]) {
      const x = itemsOf(tallyRun(o));
      const items = arrayItems(x.basis);
      const args = arrayItems(items[6]!);
      assert.equal(args.length, 3);
      assert.deepEqual(args.map((a) => arrayItems(a)[0]), ["00", "01", "02"]);
      items[6] = ar(...args.slice(0, 2));
      const edited = ar(...items);
      assert.equal(stage(x.basis, GRAPH()), "pass");
      assert.equal(stage(edited, GRAPH()), "inputs");
      assert.equal(verifyTally(claimOf(x.evaluation, edited, x.invocation), o).r.ok, false);
    }
  });
});
