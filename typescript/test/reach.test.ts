// Slice 3.61 (docs/alg2/3-61-reach.md), evidence 1: Reach of vectors/alg2/replay.md §46 on supplied
// relations, rebuilt byte for byte; the example, the level table and all seven columns over the 512
// runs; the Positions of every run rebuilt from the hand model, from the actual links on execution
// and again from the transported Basis, with the values compared at each hop, every seed and edge
// link in both directions and every incoming list; every run verified offline with no store
// callback; §46's changes and edited Bases under fresh digests; reversed delivery and a duplicate
// edge before the Set forms. Every expected figure is derived before the witness runs: the program by
// the hand encoder of ./reach-fixture.ts, every reached vertex and link by its hand model (a fixed
// point over the whole edge list, not the witness's queue), the Answer and Candidates by the hand
// result encoder, the invocation, evaluation and Replay by hand, and the Basis from §46's digests.
//
// Which routes still reach the result? d can stay reachable after one of its two incoming routes
// disappears. The Answer cannot show that; Candidates and the links can.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork, calculateBasis, calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runInstruction, runResults, type ProgramRun } from "../src/program.ts";
import { encodeValuePair, inspectValue, makeValue, type OperationRun, type Value } from "../src/value.ts";
import { decidedByBasis, positionsOf, type Path } from "./reach-paths.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { calculated, fresh, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { claimOfItems, column, handReplay, itemsOf, sized, type Items6 } from "./pointed-fixture.ts";
import {
  answerHex, ar, candidatesHex, clean, EDGE_TABLE, edgesAt, edgesHex, EDGES_T, f, a, hex, int, modelAt, ORDER, REACH,
  REACH_FILE, REACH_PIN, reachEvaluation, reachInputs, reachInvocation, reachModel, reachRun, reachedHex, RUNS, SEEDS_T,
  sha, streamHex, tx, unhex, verifyReach, VERTEX, type Edge, type ReachModel, type ReachRun,
} from "./reach-fixture.ts";

/** §46's example at (1,127): [octets, SHA-256]. */
const EXAMPLE = {
  answer: [155, "216335dc11bd72eab0f313d3852cc9ddae971fb4a7ac5277d192ab5b9d732375"],
  candidates: [477, "51401bd0b20d5e1a1069e6983ddaf2c039d1243d53d506f091c69cb1df9186b5"],
  invocation: [445, "9d648a0c360e1f99aada5494f76ce8856ac9460b078abf08c8eb928652a6ed3a"],
  evaluation: [76, "ce67e2b3ac0adda844ad44c0507ff30473d667f751f4bea55ab02b877388b28f"],
  basis: [869, "afbf8a3b6550b59ad7584f3f809c23aa96c95392812c0f17af36b35678c66912"],
  replay: [98, "7b267b90034684c536841ba9552afb61e686c46d92ed18b52cccca03ecbb18ff"],
} as const;
const POSITIONS_1_127 = [25, "74743558edde443e464d92dbf9d5c59930ab8982106b81b6f70aefbc1fea7293"] as const;
const STREAM_1_127 = "01 07 05 00 01 03 03 00 01 05 04 00 02 00 00 01 01 01 01 02 02 00 01 04 03";
/** §46's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [445, "68596696cf68746a81006144de32727f64a85908a44db80da15961fb7549800d", "4899157c1c2ee43f20f07b6253e4f5be4655815ed20b76cf5ca52726ac264db6"],
  candidates: [449, "38a90f0c64eda86bc267abcfa6e3c8d2d0c6fb9394aeb78f48a718265bc61dfa", "ca4f505f6d182a40dc9d225d231b0571f6f62769f5eba0c9f00bf631ea1dec64"],
  basis: [444, "b2e21cea7e825646256ea523b80f13ed1f2b316a7f8b4ae2c9a2760879c22cbe", "c15b15781070698f636ab59f22260f70c4f4710779479039b1735d086e4cd147"],
  replay: [445, "9d648a0c360e1f99aada5494f76ce8856ac9460b078abf08c8eb928652a6ed3a", "7b267b90034684c536841ba9552afb61e686c46d92ed18b52cccca03ecbb18ff"],
} as const;
type Level = keyof typeof LEVELS;
/** §46's concatenations over the 512 runs: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [27, 57828, "b94cd6bf05cfc6018583837ba9e9e65fc0dd72f212a14bb20a54194784b026ce"],
  candidates: [512, 148964, "40339bffcf3836a2e04f0fbee8e59907ca8ff610954657ce2e8df9f0e6277b8b"],
  invocation: [512, 150144, "7fb9547dd22c41e119ed5c64fd9d470b69200176af902d778944ce81628ab0d4"],
  evaluation: [512, 38912, "6978726e312fd9987f3b7bf4a74f2cdc493cf374763a1d8848bc43ba599d2197"],
  basis: [512, 271972, "c3491d15f669fb66b481e4d421a1bfe2db574db0920868722d8152fd93e4ac7e"],
  replay: [512, 50176, "f02a04ac8308f4a20d061770d81f71672ed92d8f348585c31c488d37978b9cd2"],
  positions: [189, 4804, "78268eef13702d383c0c89dd263c6082a38bd283cd9b24b27a2f8642e89f1167"],
} as const;
/** §46's (1,127) link table: result, seed position, incoming edge positions, source result positions. */
const TABLE_1_127 = [["b", null, [3], [3]], ["c", null, [5], [4]], ["d", null, [0, 1], [0, 1]], ["F", 0, [2], [2]], ["A", null, [4], [3]]] as const;

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const GRAPH = graphOf(REACH, []);
const bsOf = (h: string) => "5820" + h;

const cache = new Map<string, { items: Items6; run: ProgramRun }>();
function report(o: ReachRun = {}) {
  const k = JSON.stringify(o);
  if (!cache.has(k)) {
    const p = reachRun(o);
    assert.deepEqual(p.log, [], "no route");
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run });
  }
  return cache.get(k)!;
}
const at = (s: number, mask: number) => report({ at: [s, mask] });

// ---------------------------------------------------------------------------------------------
// One path: the walk on execution or after transport

const runPath = (run: ProgramRun): Path => {
  const x = runInstruction(run, 0);
  assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
  return { name: "run", closed: x.operation };
};
const calculationPath = (calc: BasisCalculation): Path => {
  const x = calculationInstruction(calc, 0, 0);
  assert.ok(x.executed && "run" in x && x.operation === "walk");
  return { name: "calculation", closed: x.run as OperationRun };
};

// ---------------------------------------------------------------------------------------------
// Edited Bases

/** Replace or drop one argument of a Basis (argument ordinal 0 seeds, 1 edges). */
function withArgument(basis: string, ordinal: number, pair: string | null): string {
  const top = arrayItems(basis);
  const args = arrayItems(top[6]!).filter((x) => pair !== null || arrayItems(x)[0] !== int(ordinal));
  if (pair !== null) {
    const k = args.findIndex((x) => arrayItems(x)[0] === int(ordinal));
    assert.ok(k >= 0);
    args[k] = ar(int(ordinal), pair);
  }
  top[6] = ar(...args);
  return ar(...top);
}
const withReached = (basis: string, m: ReachModel) => {
  const top = arrayItems(basis);
  top[10] = ar(ar("0e", ar(ar(tx("reached"), SEEDS_T))), ar(payloadOf(reachedHex(m))));
  return ar(...top);
};
const withLinks = (basis: string, edges: readonly Edge[]) => {
  const top = arrayItems(basis);
  top[11] = ar(ar("0e", ar(ar(tx("links"), EDGES_T))), ar(payloadOf(edgesHex(edges))));
  return ar(...top);
};
/** The 4.11 prerequisites hold and the calculation fails. */
function failsCalculation(basis: string): void {
  const r = checkBasisInputs(fresh(basis), GRAPH);
  if (!r.ok) return; // refused before the calculation: also no calculation
  assert.equal(calculateBasis(r.inputs, new CalculationWork()).ok, false);
}

// ---------------------------------------------------------------------------------------------

describe("§46: Reach by hand and its model", () => {
  test("194 octets at the published pin, byte for byte the vector file", () => {
    assert.deepEqual([unhex(REACH).length, sha(REACH)], REACH_PIN);
    assert.equal(REACH, REACH_FILE);
  });
  test("the typed order of the vertices and edges, derived from 01 §1 and the Refs' octets", () => {
    // Variant codes: Text 2, Ref 6, Occurrence 9.
    assert.deepEqual(ORDER.map((n) => clean(VERTEX[n]).slice(2, 4)), ["02", "02", "02", "02", "06", "06", "09"]);
    assert.ok(f < a, "F's octets precede A's");
    // Bit order is typed order: each mask keeps its bits in order.
    assert.deepEqual(edgesAt(127), EDGE_TABLE.map((e) => [...e]));
  });
  test("the hand model: (1,127)'s table and Positions; (2,127), (3,127) and (0,127); 1,044 results and 590 reached edges", () => {
    const m = modelAt(1, 127);
    assert.deepEqual(m.reached, ["b", "c", "d", "F", "A"]);
    TABLE_1_127.forEach(([n, seed, incoming, sources], j) => {
      assert.equal(m.reached[j], n);
      assert.equal(m.seed[j], seed);
      assert.deepEqual(m.incoming[j], incoming);
      assert.deepEqual(m.incoming[j]!.map((e) => m.ends[e]![0]), sources);
    });
    assert.equal(m.ends[6], null, "O → A contributes nothing");
    assert.equal(streamHex(m.positions), clean(STREAM_1_127));
    assert.deepEqual([unhex(streamHex(m.positions)).length, sha(streamHex(m.positions))], POSITIONS_1_127);
    assert.deepEqual(modelAt(2, 127).reached, ["b", "c", "d", "z", "F", "A"], "z survives without an edge");
    assert.deepEqual(modelAt(3, 127).reached, ["b", "c", "d", "F", "A", "O"], "O reaches A and eventually F");
    assert.deepEqual(modelAt(0, 127).reached, [], "the cycles have no reachable entry");
    let results = 0;
    let reachedEdges = 0;
    for (const [s, mask] of RUNS) {
      const x = modelAt(s, mask);
      results += x.reached.length;
      reachedEdges += x.reachedEdges;
    }
    assert.deepEqual([results, reachedEdges], [1044, 590]);
  });
});

describe("§46: the example, the level table and the 512 runs", () => {
  test("(1,127): six items at the published sizes; invocation, evaluation, Replay, Answer and Candidates by hand; Positions", () => {
    const r = at(1, 127);
    const x = r.items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    const m = modelAt(1, 127);
    assert.equal(x.answer, clean(answerHex(m)));
    assert.equal(x.candidates, clean(candidatesHex(m)));
    assert.equal(x.invocation, reachInvocation({ at: [1, 127] }));
    assert.equal(x.evaluation, reachEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [0, 0], "no request and no authentication");
    assert.equal(streamHex(positionsOf(runPath(r.run), m)), clean(STREAM_1_127));
    assert.equal(streamHex(positionsOf(calculationPath(calculated(x.basis, GRAPH)), m)), clean(STREAM_1_127));
  });

  test("the level table: each Invocation and Replay with the Basis fixed; each claim verifies offline only at its own level", () => {
    const x = at(1, 127).items;
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(x.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = bsOf(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      const [octets, digest, replay] = LEVELS[level];
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], [octets, digest, replay], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyReach(claim, { at: [1, 127], level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });

  test("all 512 runs: each column and the Positions stream concatenated without framing", () => {
    const all = RUNS.map(([s, mask]) => at(s, mask).items);
    const positions = RUNS.map(([s, mask]) => streamHex(modelAt(s, mask).positions));
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((i) => i[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
    const [po, pd, ph] = column(positions);
    assert.deepEqual([pd, po, ph], COLUMNS.positions, "positions");
  });

  test("every run: results by hand; Positions from the model, from execution and from the transported Basis; offline verification with no store", () => {
    let results = 0;
    let reachedEdges = 0;
    for (const [s, mask] of RUNS) {
      const m = modelAt(s, mask);
      const x = at(s, mask);
      const want = streamHex(m.positions);
      assert.equal(x.items.answer, clean(answerHex(m)), `(${s},${mask}) answer`);
      assert.equal(x.items.candidates, clean(candidatesHex(m)), `(${s},${mask}) candidates`);
      assert.deepEqual(runResults(x.run).map((o) => [o.label, enc(o.value)]), [["reached", clean(reachedHex(m))]]);
      assert.equal(streamHex(positionsOf(runPath(x.run), m)), want, `run (${s},${mask})`);
      const calc = calculated(x.items.basis, GRAPH);
      const path = calculationPath(calc);
      assert.equal(streamHex(positionsOf(path, m)), want, `calculation (${s},${mask})`);
      results += path.closed.resultSize;
      reachedEdges += path.closed.walkStorage().incoming;
      assert.equal(x.items.invocation, reachInvocation({ at: [s, mask] }), `(${s},${mask})`);
      assert.equal(x.items.evaluation, reachEvaluation(x.items.invocation));
      assert.equal(verifyReach(claimOfItems(x.items), { at: [s, mask] }).r.ok, true, `(${s},${mask})`);
    }
    assert.deepEqual([results, reachedEdges], [1044, 590], "each reached edge counted once per run");
  });
});

describe("§46: changes under the original question", () => {
  test("(1,126) and (1,125): d loses one incoming edge and stays; three Answers agree, three Candidates differ; (1,124): d disappears and d → F contributes nothing", () => {
    const [x127, x126, x125, x124] = [127, 126, 125, 124].map((mask) => at(1, mask));
    assert.equal(x126!.items.answer, x127!.items.answer);
    assert.equal(x125!.items.answer, x127!.items.answer);
    assert.equal(new Set([x127!, x126!, x125!].map((x) => x.items.candidates)).size, 3);
    const d = (x: typeof x127, mask: number) => {
      const u = runPath(x!.run).closed;
      const j = modelAt(1, mask).reached.indexOf("d");
      return u.walkSources(j).edges.map((e) => modelAt(1, mask).edges[e]![0]);
    };
    assert.deepEqual(d(x127, 127), ["b", "c"]);
    assert.deepEqual(d(x126, 126), ["c"], "the route through b disappeared");
    assert.deepEqual(d(x125, 125), ["b"], "the route through A and c disappeared");
    const m124 = modelAt(1, 124);
    // Mask 124 drops b → d and c → d: F reaches b and A, A reaches c, and nothing reaches d.
    assert.deepEqual(m124.reached, ["b", "c", "F", "A"]);
    assert.notEqual(x124!.items.answer, x127!.items.answer);
    const u = runPath(x124!.run).closed;
    const back = m124.edges.findIndex(([s, t]) => s === "d" && t === "F");
    assert.equal(u.walkEdge(back), null, "the edge back to F has no reached source");
    assert.deepEqual(u.walkSources(m124.reached.indexOf("F")), { seed: 0, edges: [] });
  });

  test("(1,63): only the unused edge disappears; Answer and the contributing edges agree; Candidates changes", () => {
    const x127 = at(1, 127);
    const x63 = at(1, 63);
    assert.equal(x63.items.answer, x127.items.answer);
    assert.notEqual(x63.items.candidates, x127.items.candidates);
    const u127 = runPath(x127.run).closed;
    const u63 = runPath(x63.run).closed;
    for (let j = 0; j < 5; j += 1) assert.deepEqual(u63.walkSources(j), u127.walkSources(j), `result ${j}`);
    assert.equal(u127.walkEdge(6), null);
  });

  test("selecting only links leaves closed idle; designating reached then fails invalid-binding at the root", () => {
    const idle = reachRun({ at: [1, 127], answers: ["links"], candidates: [] });
    assert.ok(idle.r.outcome.ok, refusal(idle.r.outcome));
    assert.deepEqual(runInstruction(idle.r.outcome.run, 0), { executed: false }, "closed is idle");
    const designated = reachRun({ at: [1, 127], answers: ["links"], candidates: ["reached"] });
    assert.equal(refusal(designated.r.outcome), "invalid-binding []");
    assert.deepEqual(designated.log, []);
  });

  test("b as a second seed beside F: Answer and Candidates agree; b leads to a seed and to F; that Basis under the original question calculates and fails verification", () => {
    const x = at(1, 127).items;
    const two = report({ seeds: ["b", "F"], edges: edgesAt(127) });
    assert.deepEqual([two.items.answer, two.items.candidates], [x.answer, x.candidates]);
    const m = reachModel(["b", "F"], edgesAt(127));
    const u = runPath(two.run).closed;
    assert.deepEqual(u.walkSources(0), { seed: 0, edges: [3] }, "b: a seed and the edge from F");
    assert.equal(streamHex(positionsOf(runPath(two.run), m)), streamHex(m.positions));
    const calc = calculated(two.items.basis, GRAPH);
    assert.equal(streamHex(positionsOf(calculationPath(calc), m)), streamHex(m.positions), "calculation succeeds with both links");
    const claim = claimOf(x.evaluation, two.items.basis, x.invocation);
    assert.equal(claim.replay, handReplay(x.evaluation, two.items.basis));
    assert.notEqual(claim.replay, x.replay, "a fresh Replay digest");
    const v = verifyReach(claim, { at: [1, 127] });
    assert.equal(v.r.ok, false);
    decidedByBasis(v.meter, x.evaluation, x.basis, two.items.basis);
  });

  test("(1,127) with just the edges argument changed to mask 126: the original links output defeats calculation; with links changed too d has one incoming edge; both fail verification", () => {
    const x = at(1, 127).items;
    const edited = withArgument(x.basis, 1, edgesHex(edgesAt(126)));
    assert.equal(stage(edited, GRAPH), "fail", "the original links output no longer matches");
    const both = withLinks(edited, edgesAt(126));
    const m = modelAt(1, 126);
    const calc = calculated(both, GRAPH);
    const u = calculationPath(calc).closed;
    assert.equal(streamHex(positionsOf(calculationPath(calc), m)), streamHex(m.positions));
    assert.equal(u.walkSources(m.reached.indexOf("d")).edges.length, 1, "one incoming edge to d");
    for (const basis of [edited, both]) {
      const claim = claimOf(x.evaluation, basis, x.invocation);
      assert.notEqual(claim.replay, x.replay);
      assert.equal(claim.replay, handReplay(x.evaluation, basis));
      const v = verifyReach(claim, { at: [1, 127] });
      assert.equal(v.r.ok, false);
      decidedByBasis(v.meter, x.evaluation, x.basis, basis);
    }
    // Removing d from the original reached output alone fails both checks.
    const m127 = modelAt(1, 127);
    const withoutD = withReached(x.basis, { ...m127, reached: m127.reached.filter((n) => n !== "d") });
    assert.equal(stage(withoutD, GRAPH), "fail");
    assert.equal(verifyReach(claimOf(x.evaluation, withoutD, x.invocation), { at: [1, 127] }).r.ok, false);
  });

  test("(0,127): both arguments stay demanded; omitting either from the Basis fails calculation and verification", () => {
    const x = at(0, 127).items;
    assert.equal(arrayItems(arrayItems(x.basis)[6]!).length, 2, "both arguments are in the Basis");
    assert.equal(stage(x.basis, GRAPH), "pass");
    for (const ordinal of [0, 1]) {
      const edited = withArgument(x.basis, ordinal, null);
      assert.notEqual(stage(edited, GRAPH), "pass", `without argument ${ordinal}`);
      failsCalculation(edited);
      assert.equal(verifyReach(claimOf(x.evaluation, edited, x.invocation), { at: [0, 127] }).r.ok, false);
    }
  });

  test("reversed delivery and a duplicate edge before the Set forms change nothing", () => {
    const once = valueOf(edgesHex(edgesAt(127)));
    const { type, value } = inspectValue(once);
    const rows = value as readonly unknown[];
    assert.equal(rows.length, 7);
    const reversed = makeValue(type, [...rows].reverse());
    const twice = makeValue(type, [rows[4], ...rows, rows[0]]);
    assert.ok(reversed.ok && twice.ok);
    assert.equal(enc(reversed.value), enc(once));
    assert.equal(enc(twice.value), enc(once));
    const base = reachInputs({ at: [1, 127] });
    for (const edges of [reversed.value, twice.value]) {
      const p = retain({ ...base, args: () => [base.args()[0]!, ["edges", edges]] });
      assert.ok(p.r.outcome.ok);
      assert.deepEqual(itemsOf(p), at(1, 127).items);
    }
  });
});
