// Slice 3.61 (docs/alg2/3-61-reach.md), evidence 2: ReachCite of vectors/alg2/replay.md §47 on the two
// stores of §22, rebuilt byte for byte with its exact imports Cite (§43, with Pointed of §39) and Reach
// (§46); the example, the level table and all seven columns over the 25 runs; the Positions of every
// run from the hand model, from execution and from the transported Basis; at (0,1) both routes from d
// back to F and the edge into F, then F → A through the union and projection producers, the selected
// port, Cite's union roles, the Pointed decisions, the component uses, the shared entries, the signed
// responses, observations and receipts to the two authored positions in a, on both paths; the same at
// (0,0), (0,4), (2,3) and with the extra copy; call order, exact callbacks, withheld deliveries and the
// empty-seed control; §47's substituted and edited Bases. Every expected figure is derived before the
// witness runs: the programs by the hand encoders of ./reach-fixture.ts, every witness, arc, union row,
// reached vertex and link by the hand models, the invocation and evaluation by hand, and the remaining
// items from §47's published digests.
//
// Which signed citations supply an edge? The walk asks nothing. Its edges arrive through a union of the
// caller's extra edges and a projection of selected pointers; only the projection leads to signatures.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest } from "../src/replay.ts";
import { CalculationWork, calculationContributors, calculationInstruction, calculationRead, calculationUse, calculationUses, type BasisCalculation } from "../src/calculation.ts";
import { runCalls, traceEntries, traceEntry } from "../src/calls.ts";
import {
  runCall, runEntries, runEntry, runInstanceInstruction, runInstances, runResults, runSequence, type ProgramRun,
} from "../src/program.ts";
import { rowEvidence } from "../src/response.ts";
import { contributorsAt } from "../src/strict.ts";
import { demandAt } from "../src/demands.ts";
import { sequenceStep } from "../src/sequence.ts";
import { linkPosition } from "../src/produce.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof } from "../src/retain.ts";
import { encodeValuePair, type OperationRun, type Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { storesOf } from "./accord-fixture.ts";
import { author } from "./hand.ts";
import { transport } from "./reproduce-fixture.ts";
import { basisItem, claimOf, evaluationItem } from "./question-fixture.ts";
import { BODY, L0, pointersAt, qPtr, R0, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { claimOfItems, column, handReplay, itemsOf, seenRows, sized, witnessRowHex, type Items6 } from "./pointed-fixture.ts";
import { numHex } from "./cite-fixture.ts";
import {
  a, ar, bs, CITE, citeEvaluation, clean, edgesAt, EXTRA_MASK, hex, int, modelAt, PAIRS, POINTED, REACH, REACH_CITE, REACH_CITE_FILE,
  REACH_CITE_PIN, REACH_PIN, reachCiteInputs, reachCiteInvocation, reachCiteModel, reachCiteRun, reachedHex, reachModel, sha, streamHex, tx, unhex,
  verifyReachCite, answerHex, candidatesHex, type ReachCiteModel, type ReachCiteRun,
} from "./reach-fixture.ts";
import { decidedByBasis, positionsOf as walkPositions } from "./reach-paths.ts";

/** §47's example at (0,1): [octets, SHA-256]. */
const EXAMPLE = {
  answer: [155, "216335dc11bd72eab0f313d3852cc9ddae971fb4a7ac5277d192ab5b9d732375"],
  candidates: [403, "dfddca9997364ddcd50483e973e43cd3e0b50cc56b9530f64c77e152819b8ada"],
  invocation: [419, "2f897583ee7b5a6740e72732bb4f50934024111a5b8c5b56b72778ee9cec7958"],
  evaluation: [1086, "ad35ae9773df551d5b8744274cbad748ec4a0d8c9697e064a2a0f52ea354205d"],
  basis: [2047, "6e8bb9c1e9b21fa80ab79f3952ddadf836fd3ae05a11b41dfffad9f27676c6f6"],
  replay: [98, "5714cbe8d830333f13e0b93ea1c7f8b4e201e5259e89698f1a8c9178ace89060"],
} as const;
const POSITIONS_0_1 = [41, "f9109e1661b43add5d154bd56d27a2fe8fc84ea667d3962d53a092ae9f60be26"] as const;
const STREAM_0_1 = "01 06 05 00 01 03 03 00 01 05 04 00 02 00 00 01 01 01 01 02 02 00 01 04 03 01 00 01 00 01 00 01 00 00 02 00 01 01 02 01 00";
const LEVELS = {
  answer: [419, "951b8d11773ec498b42e4b6b818fb6a233a603dd7be88f66559bb9860714e608", "bd66d7e4a13323e5e3f77c7c93640aa623192bb737a5ad346c781b5ee7718712"],
  candidates: [423, "12e9b3dec0105ff7665f3cd8384550a4320baaa2695617caac84e56b4a865f79", "743fda28f673b1dcab42b015b2ac76d61b9c220cdbd150dd821abd0a3cd82089"],
  basis: [418, "2a2cf168ebf9670f358a9b08e4c7bc005b95e93295b539bcb5a361e12d56d460", "fee13171fe67d98f66b1ed37e506df8c62edce9ad5f8208a13b05d1bdafa4783"],
  replay: [419, "2f897583ee7b5a6740e72732bb4f50934024111a5b8c5b56b72778ee9cec7958", "5714cbe8d830333f13e0b93ea1c7f8b4e201e5259e89698f1a8c9178ace89060"],
} as const;
type Level = keyof typeof LEVELS;
const COLUMNS = {
  answer: [2, 3707, "91227de7be52f48a5357d1f4d80398b1c3c7e3e98807be81379bf2ec6b1c13e1"],
  candidates: [4, 10281, "43f3800f87872112a0a8aec9fc76417fa3c5191f39dae4e51c478885e11c4af4"],
  invocation: [25, 10475, "c956f63ccf08ed1173263264227eed65e0347978b9044393bf2455b5344f75dd"],
  evaluation: [25, 27150, "e1a033f3895445b772b8260a1c3167c62cf6563e189beb4c64dae80edc98aaed"],
  basis: [25, 51381, "bff58c9e970c4d12ad4e0f3438f072fd07ef3ce429495e8b988f3ce0284f8b92"],
  replay: [25, 2450, "b96c4aea9b4fbf661df7fe750b099bf0073b270208b18fe9d61bbec177847d14"],
  positions: [25, 967, "8fdeac65ce88bd229f122b07969b268e7bce4413c9b334058bc865f2cb2aea28"],
} as const;
/** §47's producers of F → A: [x, y, [call ordinal, authored position] per witness, or null for no F → A]. */
const PRODUCERS: readonly (readonly [number, number, readonly (readonly [number, readonly (0 | 1)[]])[] | null])[] = [
  [0, 0, [[0, [0, 1]]]],
  [0, 1, [[0, [0]], [1, [1]]]],
  [0, 4, [[0, [0]]]],
  [2, 3, [[2, [0]]]],
  [3, 4, null],
  [4, 4, null],
];

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const GRAPH = graphOf(REACH_CITE, [CITE, POINTED, REACH]);
const bsOf = (h: string) => "5820" + h;
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof reachCiteRun> }>();
const keyOf = (o: ReachCiteRun) => JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
function report(o: ReachCiteRun = {}) {
  const k = keyOf(o);
  if (!cache.has(k)) {
    const p = reachCiteRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const at = (x: number, y: number) => report({ x, y });
const authoredOf = (row: string): number => {
  const hit = seenRows().filter((r) => clean(witnessRowHex(r)) === row);
  assert.equal(hit.length, 1, "one of a's four pointers");
  return hit[0]!.position;
};

// ---------------------------------------------------------------------------------------------
// One path: every instance and operation, on execution or after transport

interface Path {
  readonly name: string;
  readonly arcs: OperationRun;
  readonly given: OperationRun;
  /** The picked port and the reach call's edges argument, as received by the child. */
  readonly picked: Value;
  readonly cite: { readonly instance: number; readonly both: OperationRun; readonly ports: readonly [Value, Value] };
  readonly pointed: readonly [{ readonly instance: number; readonly kept: OperationRun }, { readonly instance: number; readonly kept: OperationRun }];
  readonly reach: { readonly instance: number; readonly closed: OperationRun };
}
function runPath(run: ProgramRun): Path {
  const op = (instance: number, k: number) => {
    const x = runInstanceInstruction(run, instance, k);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined, `${instance}:${k}`);
    return x.operation;
  };
  const picked = runCall(run, 0, 0);
  assert.ok(picked.executed);
  assert.deepEqual(picked.ports.map((p) => p.label), ["witnesses"]);
  const one = runCall(run, picked.child, 0);
  const two = runCall(run, picked.child, 1);
  assert.ok(one.executed && two.executed);
  assert.deepEqual(runInstanceInstruction(run, picked.child, 3), { executed: false }, "Cite's shown is idle");
  for (const c of [one, two]) assert.deepEqual(runInstanceInstruction(run, c.child, 2), { executed: false }, "Pointed's shown is idle");
  const follow = runCall(run, 0, 3);
  assert.ok(follow.executed);
  assert.deepEqual(follow.ports.map((p) => p.label), ["reached"]);
  return {
    name: "run", arcs: op(0, 1), given: op(0, 2), picked: picked.ports[0]!.value,
    cite: { instance: picked.child, both: op(picked.child, 2), ports: [one.ports[0]!.value, two.ports[0]!.value] },
    pointed: [{ instance: one.child, kept: op(one.child, 1) }, { instance: two.child, kept: op(two.child, 1) }],
    reach: { instance: follow.child, closed: op(follow.child, 0) },
  };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (instance: number, k: number) => {
    const x = calculationInstruction(calc, instance, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize", `${instance}:${k}`);
    return x.run as OperationRun;
  };
  const callAt = (instance: number, k: number) => {
    const c = calculationInstruction(calc, instance, k);
    assert.ok(c.executed && c.operation === "call");
    return c;
  };
  const picked = callAt(0, 0);
  const one = callAt(picked.child, 0);
  const two = callAt(picked.child, 1);
  assert.deepEqual(calculationInstruction(calc, picked.child, 3), { executed: false });
  const follow = callAt(0, 3);
  return {
    name: "calculation", arcs: op(0, 1), given: op(0, 2), picked: picked.ports[0]!,
    cite: { instance: picked.child, both: op(picked.child, 2), ports: [one.ports[0]!, two.ports[0]!] },
    pointed: [{ instance: one.child, kept: op(one.child, 1) }, { instance: two.child, kept: op(two.child, 1) }],
    reach: { instance: follow.child, closed: op(follow.child, 0) },
  };
}

/** One witness behind an edge of given: its position in picked.witnesses, its call roles and, per role,
 * the Pointed instance's kept and seen positions. */
interface Witness { readonly picked: number; readonly authored: number; readonly roles: { readonly call: 0 | 1; readonly kept: number; readonly seen: number }[] }
/** The extra contribution and the witnesses behind one edge of given, followed through the union,
 * the projection, the picked port, Cite's union and each Pointed decision, values compared at each hop. */
function behind(p: Path, edge: number): { extra: boolean; witnesses: Witness[] } {
  const row = enc(p.given.resultRow(edge));
  let extra = false;
  const witnesses: Witness[] = [];
  for (const [role, q] of p.given.unionSources(edge)) {
    if (role === "left") {
      assert.equal(enc(p.given.inputRow(q)), row, `${p.name}: extra's row`);
      extra = true;
      continue;
    }
    assert.equal(enc(p.given.rightRow(q)), row, `${p.name}: arcs' row`);
    assert.equal(enc(p.arcs.resultRow(q)), row);
    const project = p.arcs.links();
    assert.ok(project.kind === "project");
    for (const k of project.contributors[q]!) {
      const w = enc(p.arcs.inputRow(k));
      assert.equal(payloadOf(w), arrayItems(payloadOf(enc(p.picked)))[k], `${p.name}: picked.witnesses ${k}`);
      assert.equal(enc(p.cite.both.resultRow(k)), w, "picked is Cite's both.rows");
      const roles: Witness["roles"] = [];
      for (const [r, j] of p.cite.both.unionSources(k)) {
        const call = r === "left" ? 0 : 1;
        const input = r === "left" ? p.cite.both.inputRow(j) : p.cite.both.rightRow(j);
        assert.equal(enc(input), w);
        const kept = p.pointed[call]!.kept;
        const where = kept.links();
        assert.ok(where.kind === "where");
        const seen = where.kept[j]!;
        assert.equal(where.decisions[seen], true, `${p.name}: Pointed ${call} kept seen ${seen}`);
        assert.equal(where.decisions.filter(Boolean).length, 1, "every other pointer was a decided miss");
        assert.equal(enc(kept.resultRow(j)), w);
        assert.equal(enc(kept.inputRow(seen)), w);
        roles.push({ call, kept: j, seen });
      }
      witnesses.push({ picked: k, authored: authoredOf(payloadOf(w)), roles });
    }
  }
  return { extra, witnesses };
}
/** §47's Positions of one path: the walk's stream, then one group per edge of given. */
function positionsOf(p: Path, m: ReachCiteModel): number[] {
  assert.equal(enc(p.reach.closed.rightInput!), enc(p.given.result), `${p.name}: the child's edges are given.rows`);
  const out = walkPositions({ name: p.name, closed: p.reach.closed }, m.reach);
  for (let e = 0; e < p.given.resultSize; e += 1) {
    const b = behind(p, e);
    out.push(b.extra ? 1 : 0, b.witnesses.length);
    for (const w of b.witnesses) out.push(w.authored, w.roles.reduce((mask, r) => mask | (1 << r.call), 0));
  }
  return out;
}
/** F → A's position in given, or -1. */
const fToA = (m: ReachCiteModel) => m.given.findIndex((g) => g.edge[0] === "F" && g.edge[1] === "A");

// ---------------------------------------------------------------------------------------------

describe("§47: ReachCite and its imports by hand", () => {
  test("977 octets at the published pin, byte for byte the vector file; Cite and Reach at their pins", () => {
    assert.deepEqual([unhex(REACH_CITE).length, sha(REACH_CITE)], REACH_CITE_PIN);
    assert.equal(REACH_CITE, REACH_CITE_FILE);
    assert.equal(sha(CITE), "1bb7a8bb11ccbe376366a9a49750432200fcf9b20d87c43381290647b26a11f0");
    assert.equal(sha(REACH), REACH_PIN[1]);
    // The import pins in the bytes: cite then reach.
    assert.ok(REACH_CITE.indexOf(bs(sha(CITE))) < REACH_CITE.indexOf(bs(sha(REACH))));
  });
  test("the hand model: §47's producers of F → A; only bit 4 adds A and c; an edge from O cannot reach A from F", () => {
    for (const [x, y, producers] of PRODUCERS) {
      const m = reachCiteModel(x, y);
      const k = fToA(m);
      if (producers === null) {
        assert.equal(k, -1, `(${x},${y})`);
        assert.deepEqual(m.reach.reached, ["b", "d", "F"], `(${x},${y})`);
        continue;
      }
      assert.deepEqual(m.given[k]!.witnesses.map((w) => [w.authored, [0, 1].filter((b) => w.mask & (1 << b))]), producers, `(${x},${y})`);
      assert.equal(m.given[k]!.extra, false);
      assert.deepEqual(m.reach.reached, ["b", "c", "d", "F", "A"], `(${x},${y})`);
    }
    // (3,4): O → A is in given and reaches nothing new.
    const m34 = reachCiteModel(3, 4);
    assert.ok(m34.given.some((g) => g.edge[0] === "O"));
    // (2,3): the quotes witness at 2 is after the witness at 3 in typed order.
    assert.deepEqual(reachCiteModel(2, 3).picked.map((w) => w.authored), [3, 2]);
    assert.equal(streamHex(reachCiteModel(0, 1).positions), clean(STREAM_0_1));
    assert.deepEqual([unhex(clean(STREAM_0_1)).length, sha(STREAM_0_1)], POSITIONS_0_1);
    // The child's stream is §46's at seed set 1 and the given mask.
    assert.deepEqual(reachCiteModel(0, 1).reach.positions, modelAt(1, EXTRA_MASK | 16).positions);
  });
});

describe("§47: the example, the level table and the 25 runs", () => {
  test("(0,1): six items at the published sizes; invocation, evaluation and Replay by hand; Answer equals §46's (1,127); Positions on both paths", () => {
    const r = at(0, 1);
    const x = r.items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    const m = reachCiteModel(0, 1);
    assert.equal(x.answer, clean(answerHex(m.reach)));
    assert.equal(x.candidates, clean(candidatesHex(m.reach)));
    assert.equal(x.invocation, reachCiteInvocation({ x: 0, y: 1 }));
    assert.equal(x.evaluation, citeEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [2, 4], "two requests, four authentications: walking asks nothing");
    assert.equal(streamHex(positionsOf(runPath(r.run), m)), clean(STREAM_0_1));
    assert.equal(streamHex(positionsOf(calculationPath(calculated(x.basis, GRAPH)), m)), clean(STREAM_0_1));
  });

  test("the level table: each claim verifies offline only at its own level", () => {
    const x = at(0, 1).items;
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(x.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = bsOf(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyReachCite(claim, { x: 0, y: 1, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });

  test("all 25 runs: each column and the Positions stream concatenated without framing; the first three Answers and Candidates agree", () => {
    const all = PAIRS.map(([x, y]) => at(x, y).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((i) => i[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
    const [po, pd, ph] = column(PAIRS.map(([x, y]) => streamHex(reachCiteModel(x, y).positions)));
    assert.deepEqual([pd, po, ph], COLUMNS.positions);
    const first = [at(0, 0), at(0, 1), at(0, 4)].map((r) => [r.items.answer, r.items.candidates]);
    assert.deepEqual(first[1], first[0]);
    assert.deepEqual(first[2], first[0]);
  });

  test("every run: results by hand; all six arguments demanded; Positions on execution and after transport; offline verification", () => {
    for (const [x, y] of PAIRS) {
      const m = reachCiteModel(x, y);
      const r = at(x, y);
      assert.deepEqual(runResults(r.run).map((o) => [o.label, enc(o.value)]), [["reached", clean(reachedHex(m.reach))]], `(${x},${y})`);
      assert.equal(r.items.invocation, reachCiteInvocation({ x, y }));
      assert.equal(r.items.evaluation, citeEvaluation(r.items.invocation));
      assert.equal(arrayItems(arrayItems(r.items.basis)[6]!).length, 6, "every argument is demanded");
      assert.equal(arrayItems(arrayItems(r.items.basis)[9]!).length, 2, "two request entries");
      const want = streamHex(m.positions);
      assert.equal(streamHex(positionsOf(runPath(r.run), m)), want, `run (${x},${y})`);
      assert.equal(streamHex(positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m)), want, `calculation (${x},${y})`);
      assert.equal(verifyReachCite(claimOfItems(r.items), { x, y }).r.ok, true, `(${x},${y})`);
    }
  });
});

describe("§47: from d back to the signed positions in a, on execution and after transport", () => {
  test("(0,1): both routes from d back to F, the edge into F, then F → A to authored 0 (call one) and 1 (call two)", () => {
    const r = at(0, 1);
    const m = reachCiteModel(0, 1);
    for (const p of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
      const u = p.reach.closed;
      const name = (j: number) => m.reach.reached[j];
      const d = m.reach.reached.indexOf("d");
      // Follow each incoming edge back one source at a time until F.
      const routes = u.walkSources(d).edges.map((e) => {
        const route = [e];
        let j = u.walkEdge(e)![0];
        while (name(j) !== "F") {
          const into = u.walkSources(j).edges;
          assert.equal(into.length, 1, `${p.name}: one way into ${name(j)}`);
          route.push(into[0]!);
          j = u.walkEdge(into[0]!)![0];
        }
        return route.map((k) => m.reach.edges[k]!.join("→"));
      });
      assert.deepEqual(routes, [["b→d", "F→b"], ["c→d", "A→c", "F→A"]], p.name);
      const f = u.walkSources(m.reach.reached.indexOf("F"));
      assert.deepEqual([f.seed, f.edges.map((k) => m.reach.edges[k]!.join("→"))], [0, ["d→F"]], `${p.name}: F is a seed and d → F enters it`);
      const k = fToA(m);
      const b = behind(p, k);
      assert.equal(b.extra, false);
      assert.deepEqual(b.witnesses.map((w) => [w.picked, w.authored, w.roles.map((x) => [x.call, x.kept, x.seen])]), [[0, 0, [[0, 0, 0]]], [1, 1, [[1, 0, 1]]]], p.name);
    }
  });

  test("(0,0), (0,4), (2,3) and the extra copy: the roles and authored positions behind F → A", () => {
    const cases: [ReachCiteRun, readonly (readonly [number, number, readonly (readonly [number, number])[]])[], boolean][] = [
      [{ x: 0, y: 0 }, [[0, 0, [[0, 0], [1, 0]]]], false],
      [{ x: 0, y: 4 }, [[0, 0, [[0, 0]]]], false],
      [{ x: 2, y: 3 }, [[1, 2, [[0, 3]]]], false],
      [{ x: 0, y: 1, extra: edgesAt(EXTRA_MASK | 16) }, [[0, 0, [[0, 0]]], [1, 1, [[1, 1]]]], true],
    ];
    for (const [o, want, extra] of cases) {
      const r = report(o);
      const m = reachCiteModel(o.x!, o.y!, o.extra);
      for (const p of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
        const b = behind(p, fToA(m));
        assert.equal(b.extra, extra, `${p.name} ${JSON.stringify(o)}`);
        assert.deepEqual(b.witnesses.map((w) => [w.picked, w.authored, w.roles.map((x) => [x.call, x.seen])]), want, `${p.name} ${JSON.stringify(o)}`);
        assert.equal(streamHex(positionsOf(p, m)), streamHex(m.positions));
      }
    }
    // With the extra copy the edge has both union roles; the result and candidate bytes stay those of (0,1).
    const copy = report({ x: 0, y: 1, extra: edgesAt(EXTRA_MASK | 16) });
    assert.deepEqual([copy.items.answer, copy.items.candidates], [at(0, 1).items.answer, at(0, 1).items.candidates]);
    assert.deepEqual(runPath(copy.run).given.unionSources(4), [["left", 4], ["right", 0]]);
  });

  test("each witness's component uses on execution: the entry, the response row, the receipt and observation proofs and a's body at the authored position", () => {
    for (const [x, y] of [[0, 0], [0, 1], [0, 4], [2, 3]] as const) {
      const m = reachCiteModel(x, y);
      const { run, p: retained } = at(x, y);
      const path = runPath(run);
      const seq = runSequence(run);
      assert.equal(runInstances(run), 5, "root, Cite, two Pointed and Reach");
      assert.equal(runEntries(run), 2);
      assert.deepEqual([0, 1].map((e) => [runEntry(run, e).name, runEntry(run, e).uses]), [["L", [[0, 0], [1, 0]]], ["R", [[0, 1], [1, 1]]]],
        "two entries; the second Pointed call reuses both");
      for (const w of behind(path, fToA(m)).witnesses) {
        for (const role of w.roles) {
          const read = runInstanceInstruction(run, path.pointed[role.call]!.instance, 0);
          assert.ok(read.executed && read.read !== null && read.read !== undefined);
          const copies = contributorsAt(read.read, role.seen);
          assert.deepEqual(copies.map((c) => [c.demand, c.row]), [[0, role.seen], [1, role.seen]], "an L copy and an R copy");
          for (const c of copies) {
            const demand = demandAt(sequenceStep(seq, role.call).demands, c.demand);
            assert.ok(demand.mode === "strict");
            const ev = rowEvidence(demand.response, c.row);
            assert.deepEqual([hex(ev.ref), hex(ev.body), ev.position], [a, hex(BODY.a!), w.authored], "a's body at the authored position");
            const entries = [0, 1].filter((e) => runEntry(run, e).uses.some(([t, d]) => t === role.call && d === c.demand));
            assert.equal(entries.length, 1);
            const position = linkPosition(retained.r.links!, entries[0]!);
            assert.equal(replayRecordEntry(retained.r.record!, position).entry, entries[0]!);
            const h = c.demand === 0 ? L0 : R0;
            const { o, z } = stipulated(qPtr(h, a), pointersAt(h, "a").resp);
            for (const kind of ["observation", "receipt"] as const) {
              const auth = replayRecordProof(retained.r.record!, position, 0, kind, 0);
              const body = kind === "observation" ? o : z;
              const proof = evaluationAuthentication(replayRecordEvaluation(retained.r.record!), auth);
              assert.equal(hex(proof.ref), sha(hex(body)), kind);
              assert.equal(hex(proof.proof), hex(author(body)), kind);
            }
          }
        }
      }
    }
  });

  test("after transport each witness's copies reach their own signed responses, observations and receipts", () => {
    for (const [x, y] of [[0, 0], [0, 1], [0, 4], [2, 3]] as const) {
      const m = reachCiteModel(x, y);
      const { items } = at(x, y);
      const calc = calculated(items.basis, GRAPH);
      const path = calculationPath(calc);
      const basis = basisItem(items.basis);
      const ev = evaluationItem(items.evaluation);
      const { L, R } = storesOf();
      const received = transport([L, R], ["L", "R"], items.evaluation);
      assert.equal(evaluationAuthentications(ev), 4);
      assert.equal(calculationUses(calc), 4, "four uses of two entries");
      const proofs = new Map<string, string>();
      for (let i = 0; i < 4; i++) {
        const auth = evaluationAuthentication(ev, i);
        proofs.set(hex(auth.ref), hex(auth.proof));
      }
      for (const w of behind(path, fToA(m)).witnesses) {
        for (const role of w.roles) {
          const read = calculationInstruction(calc, path.pointed[role.call]!.instance, 0);
          assert.ok(read.executed && read.operation === "read");
          const copies = calculationContributors(calc, read.read, role.seen);
          assert.equal(copies.length, calculationRead(calc, read.read).width);
          for (const c of copies) {
            const use = calculationUse(calc, c.use);
            const q = basisRequest(basis, use.entry);
            const request = evaluationRequest(ev, use.entry);
            assert.ok(q.name === "L" || q.name === "R");
            const h = q.name === "L" ? L0 : R0;
            const ask = qPtr(h, a);
            assert.equal(received.at[use.entry]!.q, ask);
            assert.deepEqual([request.name, request.index, request.strict], [q.name, "pointers", true]);
            const { resp } = pointersAt(h, "a");
            assert.equal(hex(received.held(use.entry).response!), resp);
            assert.ok(q.response.form === "rows");
            assert.equal(hex(q.response.commitment), sha(resp));
            assert.equal(arrayItems(payloadOf(enc(q.response.rows)))[c.row], payloadOf(enc(path.pointed[role.call]!.kept.inputRow(role.seen))));
            const { o, z } = stipulated(ask, resp);
            for (const body of [o, z]) assert.equal(proofs.get(sha(hex(body))), hex(author(body)));
          }
        }
      }
    }
  });
});

const withheldR: Vary = (s) => {
  const answer = pointersAt(R0, "a");
  withhold(s.R!, qPtr(R0, a), answer.resp, answer.bodies);
};

describe("§47: call order, callbacks, substitutions, edits and withheld deliveries", () => {
  test("entered call paths [0], [0,0], [0,1], [3]; two answer callbacks for a, none from walk", () => {
    for (const [x, y] of [[0, 1], [4, 4]] as const) {
      const o = reachCiteInputs({ x, y });
      const log: unknown[] = [];
      const r = runCalls(o.selection(), o.args(), ["reached"], ["links"], "replay", false, null, o.table(log) as never, o.assignments as never, [], () => true);
      assert.ok(r.outcome.ok);
      const t = r.diagnostic!;
      assert.equal(traceEntries(t), 4);
      assert.deepEqual([0, 1, 2, 3].map((i) => traceEntry(t, i).path), [[0], [0, 0], [0, 1], [3]]);
      const calls = log as { kind: string; arg: string }[];
      const answers = calls.filter((c) => c.kind === "answer");
      assert.equal(answers.length, 2, "one answer callback per store");
      assert.ok(answers.every((c) => c.arg.includes(bs(a))), "every question is about a");
    }
  });

  test("(0,4)'s Basis under (0,1): the same results with only authored 0 behind F → A; verification fails", () => {
    const x01 = at(0, 1).items;
    const b04 = at(0, 4).items.basis;
    const calc = calculated(b04, GRAPH);
    const p = calculationPath(calc);
    assert.equal(enc(p.reach.closed.result), clean(reachedHex(reachCiteModel(0, 1).reach)));
    assert.deepEqual(behind(p, 4).witnesses.map((w) => w.authored), [0]);
    const claim = claimOf(x01.evaluation, b04, x01.invocation);
    assert.equal(claim.replay, handReplay(x01.evaluation, b04));
    const v = verifyReachCite(claim, { x: 0, y: 1 });
    assert.equal(v.r.ok, false);
    decidedByBasis(v.meter, x01.evaluation, x01.basis, b04);
  });

  test("y changed to 3 in (0,1)'s Basis: links lacks O → A, so calculation fails; verification fails", () => {
    const x = at(0, 1).items;
    const top = arrayItems(x.basis);
    const args = arrayItems(top[6]!);
    assert.equal(arrayItems(args[3]!)[0], int(3));
    args[3] = ar(int(3), numHex(3));
    top[6] = ar(...args);
    const edited = ar(...top);
    assert.equal(stage(edited, GRAPH), "fail");
    const v = verifyReachCite(claimOf(x.evaluation, edited, x.invocation), { x: 0, y: 1 });
    assert.equal(v.r.ok, false);
    decidedByBasis(v.meter, x.evaluation, x.basis, edited);
  });

  test("R withheld at (4,4): verification fails; a fresh run is incomplete at instructions[0] three times; extra alone gives the same vertices", () => {
    assert.equal(verifyReachCite(claimOfItems(at(4, 4).items), { x: 4, y: 4, vary: withheldR }).r.ok, false);
    const fresh = reachCiteRun({ x: 4, y: 4, vary: withheldR });
    assert.equal(refusal(fresh.r.outcome), `incomplete [["instructions",0],["instructions",0],["instructions",0]]`);
    assert.deepEqual(reachModel(["F"], edgesAt(EXTRA_MASK)).reached, reachCiteModel(4, 4).reach.reached);
  });

  test("empty seeds at (0,1): the empty result still needs given and both reads; withholding R gives the same failure and refusal", () => {
    const r = report({ x: 0, y: 1, seeds: [] });
    const m = reachCiteModel(0, 1, edgesAt(EXTRA_MASK), []);
    assert.deepEqual(m.reach.reached, []);
    assert.equal(r.items.answer, clean(answerHex(m.reach)));
    const ev = arrayItems(r.items.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [2, 4], "both reads");
    for (const path of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
      assert.equal(path.reach.closed.resultSize, 0);
      assert.equal(path.reach.closed.rightSize, 6, "given reached the child");
      assert.equal(streamHex(positionsOf(path, m)), streamHex(m.positions));
    }
    const question = { x: 0, y: 1, seeds: [] };
    assert.equal(verifyReachCite(claimOfItems(r.items), question).r.ok, true);
    // Both Pointed calls ask L then R. Without either entry the first call must stop
    // at that lookup, before building even one union or inspecting a pointer.
    const top = arrayItems(r.items.basis);
    const entries = arrayItems(top[9]!);
    assert.equal(entries.length, 2);
    for (const k of [0, 1]) {
      top[9] = ar(entries[1 - k]!);
      const edited = ar(...top);
      const meter = new CalculationWork();
      assert.equal(stage(edited, GRAPH, meter), "fail", `missing entry ${k}`);
      assert.deepEqual([meter.reads, meter.lookups, meter.misses, meter.unions], [1, k + 1, 1, 0]);
      // Three arguments to Cite and two to its first Pointed child.
      assert.deepEqual([meter.expression.executed, meter.expression.vertexVisits, meter.expression.edgeVisits], [5, 0, 0]);
      assert.equal(verifyReachCite(claimOf(r.items.evaluation, edited, r.items.invocation), question).r.ok, false);
    }
    assert.equal(verifyReachCite(claimOfItems(r.items), { x: 0, y: 1, seeds: [], vary: withheldR }).r.ok, false);
    const fresh = reachCiteRun({ x: 0, y: 1, seeds: [], vary: withheldR });
    assert.equal(refusal(fresh.r.outcome), `incomplete [["instructions",0],["instructions",0],["instructions",0]]`);
  });
});
