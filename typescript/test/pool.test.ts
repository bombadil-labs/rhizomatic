// Slice 3.59 (docs/alg2/3-59-union.md), evidence 1: Pool of vectors/alg2/replay.md §42, rebuilt byte
// for byte; both pins, the example, the level table and all seven columns over the 1,024 runs; every
// run checked offline with no store; the positions rebuilt from the hand model and twice from the
// real links, on execution and on calculation from the transported Basis, with the input and result
// values at every position, empty ranges included; at (11,22) every alphabet row followed through
// every contributor to the exact operand, clip and local offset, then again with reversed operands,
// at (9,22) and with west twice; real Answer and Candidates runs against the projections; both Basis
// edits with fresh digests. Every expected figure is derived before the witness runs: the programs
// by the hand encoder of ./pool-fixture.ts, every clips row and role by its hand merge, every opened
// and alphabet row by §40's hand model at the bitwise OR, the invocation, evaluation and Replay by
// hand, and the remaining items from §42's published digests.
//
// Which input supplied this clip? The union keeps a clip once with both sources, left before right,
// and keeps two clips with identical contents apart. A role names an operand of this run, not an
// owner or an author.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { runInstruction, runResults, type ProgramRun } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { encodeValuePair, type OperationRun, type Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { ar, claimOfItems, column, handReplay, hex, itemsOf, sha, sized, tx, unhex, type Items6 } from "./addresses-fixture.ts";
import { alphabetOutHex, clipP, listHex, numP, octetsOf, sitesOutHex, CLIPS } from "./alphabet-fixture.ts";
import {
  ALPHA_T, clipsAt, clipsHex, handEvaluation, handInvocation, POOL, POOL_FILE, POOL_PIN, poolInputs, poolModel, poolRun, REVERSED, REVERSED_PIN,
  SITES_T, verifyPool, WEST_TWICE, type PoolModel, type PoolRun,
} from "./pool-fixture.ts";

/** §42's example at (11,22): [octets, SHA-256]. */
const EXAMPLE = {
  answer: [102, "f804a67d9ce9fa807f80070d701e9e5d2282abdaac134fe6a247980af36db649"],
  candidates: [382, "a469db88e63a49fa35c910c472591ed7d82429cee925fd7aa63135b7bf8b2089"],
  invocation: [185, "e279ae5d6e812cb72b05a5707663569972db34f01f449b6adf7b38fcf4d2127e"],
  evaluation: [76, "b3368b380444e36a8a0210734a007bd40b885c9ce8a9a190dd7ce1eb5e8522e4"],
  basis: [514, "d31e5920cba485614ec8965947ce40ced814fc9bb27023209d387dc8935f2213"],
  replay: [98, "9f8d4e85c837710cc2c1c5acad1eee8dd1fed455d8fdb9fb6a5bd5ca90991ce5"],
} as const;
/** §42's concatenations: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [4, 100880, "5dc464774875a09fcb8bf6a496bb74ac3a91859aa20ef264f72a0140fac77a67"],
  candidates: [16, 331792, "f8f9d95bd59fb35618bd3b4b2a1a36da81d6756a4738faa187a8702bb0da9b47"],
  invocation: [1024, 178176, "edafdc992ba49cea801d7ab089f1ba726ffedc2ab9f7d7ba023a4b87a56a63b2"],
  evaluation: [1024, 77824, "7a303d769dafb6c48be9112aff80f39b1db6fea05126ec2a0adf74cbdc1b8bb7"],
  basis: [1024, 455696, "ededc9b82449769934396d2191a7c559e970f132a1b1368cb37967fb7192dd60"],
  replay: [1024, 100352, "4ce5f2e7de259e6a6f5c3b5162efa4f537eac5cce1c93d9ac9a7cc29d352654b"],
  positions: [364, 17152, "7d35eb277b5e1ec3ef7a25a99b56c76998630855b48a3c41e81f73e190585df2"],
} as const;
/** §42's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [185, "9d9e522c3ba5dca8e76a16e9f7a1e2bb574520a106b958bbfc3d69ffce2ab9f9", "8f123024c604459ddf83c8a6464aed0a88a7ddb64a3929114f589b32cfd48a14"],
  candidates: [189, "93a55666462a64c786127e695bfa21f44c1ba3f9cd56892ea090a93a2bc010a9", "409b5cf38e2385cac01f8a10a0703448462dbb2ed1b6f8ee9d66b724c7afca59"],
  basis: [184, "5c08d95c74e8480ce26f7e37c87e2fb552be41100d270e94fc3740c111c3381e", "a9f8c13db6b7f2244f0cbcf45dfbed6e002e9b1c2d3d051f33f98009e6dd161d"],
  replay: [185, "e279ae5d6e812cb72b05a5707663569972db34f01f449b6adf7b38fcf4d2127e", "9f8d4e85c837710cc2c1c5acad1eee8dd1fed455d8fdb9fb6a5bd5ca90991ce5"],
} as const;
type Level = keyof typeof LEVELS;
/** §42's stream at (11,22), as printed. */
const STREAM_11_22 = "03 03 05 01 00 00 02 00 01 01 00 01 01 01 01 00 02 01 01 02".replace(/\s+/g, "");
/** §42's (11,22) table: id, west position, east position, opened range. */
const TABLE_11_22 = [
  ["e", 0, null, [0, 0]], ["a", 1, 0, [0, 3]], ["b", null, 1, [3, 6]], ["c", 2, null, [6, 9]], ["d", null, 2, [9, 12]],
] as const;

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const PAIRS: readonly (readonly [number, number])[] = Array.from({ length: 1024 }, (_, i) => [i >> 5, i & 31] as const);
const cache = new Map<string, { items: Items6; run: ProgramRun }>();
function report(o: PoolRun = {}) {
  const k = JSON.stringify(o);
  if (!cache.has(k)) {
    const p = poolRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    // Pool has no slots: no route and no decision beyond the use itself.
    assert.deepEqual([p.log, p.seen.length], [[], 1], "one authorization of the use, no route");
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run });
  }
  return cache.get(k)!;
}
const pair = (west: number, east: number) => report({ west, east });
const GRAPH = graphOf(POOL, []);
const REVERSED_GRAPH = graphOf(REVERSED, []);
const TWICE_GRAPH = graphOf(WEST_TWICE, []);
const bs32 = (h: string) => "5820" + h;

// ---------------------------------------------------------------------------------------------
// One path: clips, opened and used

interface Path { readonly name: string; readonly clips: OperationRun; readonly opened: OperationRun; readonly used: OperationRun }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
    return x.operation;
  };
  return { name: "run", clips: op(0), opened: op(1), used: op(2) };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  return { name: "calculation", clips: op(0), opened: op(1), used: op(2) };
}

/**
 * §42's position octets of one path from its links alone, with every value on the way: both bound
 * sides row by row, each clips row with its one or two roles (each role's input row equals the clips
 * row), each by the single-row query and by the bulk links, then each clip's opened range and every
 * opened row, empty ranges included, against the hand model.
 */
function positionsOf(p: Path, m: PoolModel): number[] {
  const u = p.clips;
  assert.equal(u.kind, "union");
  assert.equal(enc(u.input), clipsHex(m.west), `${p.name}: left input`);
  assert.equal(enc(u.rightInput!), clipsHex(m.east), `${p.name}: right input`);
  assert.equal(u.inputSize, m.west.length);
  assert.equal(u.rightSize, m.east.length);
  for (let i = 0; i < u.inputSize; i += 1) assert.equal(payloadOf(enc(u.inputRow(i))), clipP(m.west[i]!), `${p.name}: west ${i}`);
  for (let j = 0; j < u.rightSize; j += 1) assert.equal(payloadOf(enc(u.rightRow(j))), clipP(m.east[j]!), `${p.name}: east ${j}`);
  assert.equal(enc(u.result), clipsHex(m.clips.map((r) => r.clip)), `${p.name}: clips`);
  assert.equal(u.resultSize, m.clips.length);
  const links = u.links();
  assert.ok(links.kind === "union");
  assert.equal(links.sources.length, u.resultSize);
  const out = [u.inputSize, u.rightSize, u.resultSize];
  let total = 0;
  for (let k = 0; k < u.resultSize; k += 1) {
    const row = payloadOf(enc(u.resultRow(k)));
    assert.equal(row, clipP(m.clips[k]!.clip), `${p.name}: clips ${k}`);
    const sources = u.unionSources(k);
    assert.deepEqual(links.sources[k], sources, `${p.name}: bulk and single agree at ${k}`);
    out.push(sources.length);
    for (const [role, position] of sources) {
      const input = role === "left" ? u.inputRow(position) : u.rightRow(position);
      assert.equal(payloadOf(enc(input)), row, `${p.name}: ${role} ${position} supplied clips ${k}`);
      out.push(role === "left" ? 0 : 1, position);
      total += 1;
    }
    // The ordinals the hand model gives, read in operand order.
    assert.deepEqual(sources.map(([r, q]) => [r === "left" ? 0 : 1, q]), m.clips[k]!.roles, `${p.name}: roles ${k}`);
  }
  assert.equal(total, u.inputSize + u.rightSize, "exactly m + n links");
  // opened reads clips.rows unchanged: every range and row, empty ones included.
  assert.equal(enc(p.opened.input), enc(u.result), `${p.name}: opened reads clips.rows`);
  const opened = p.opened.links();
  assert.ok(opened.kind === "expand");
  const am = m.alphabet;
  m.clips.forEach((r, i) => {
    const [start, end] = opened.ranges[i]!;
    assert.deepEqual([start, end], am.ranges[i], `${p.name}: range ${i}`);
    assert.equal(end - start, octetsOf(r.clip).length);
    assert.equal(enc(p.opened.selection(i)), listHex(r.clip), `${p.name}: the selected List of clips ${i}`);
    for (let k = start; k < end; k += 1) assert.deepEqual(opened.sources[k], [i, k - start]);
  });
  assert.equal(enc(p.opened.result), sitesOutHex(am), `${p.name}: sites`);
  assert.equal(enc(p.used.result), alphabetOutHex(am), `${p.name}: alphabet`);
  return out;
}

/** Every path from one alphabet row back to supplied rows: [opened, clips, local, role, position]. */
function pathsFrom(p: Path, j: number): [number, number, number, "left" | "right", number][] {
  const used = p.used.links();
  const opened = p.opened.links();
  assert.ok(used.kind === "project" && opened.kind === "expand");
  const out: [number, number, number, "left" | "right", number][] = [];
  const row = arrayItems(payloadOf(enc(p.used.resultRow(j))));
  for (const k of used.contributors[j]!) {
    const source: readonly [number, number | null] = opened.sources[k]!;
    const i: number = source[0];
    const local: number | null = source[1];
    assert.ok(local !== null);
    const clip = arrayItems(payloadOf(enc(p.clips.resultRow(i))));
    // The hops: the alphabet row's media is the clip's media; its value is the clip's octet there.
    const [media, contents] = arrayItems(clip[0]!);
    assert.equal(media, row[0], `${p.name}: media of clips ${i}`);
    assert.equal(numP(Buffer.from(bstr(contents!), "hex")[local]!), row[1], `${p.name}: octet ${local} of clips ${i}`);
    for (const [role, q] of p.clips.unionSources(i)) {
      const supplied = role === "left" ? p.clips.inputRow(q) : p.clips.rightRow(q);
      assert.equal(enc(supplied), enc(p.clips.resultRow(i)), `${p.name}: the exact supplied row`);
      assert.equal(enc(supplied), enc(p.opened.inputRow(i)), `${p.name}: the row opened read`);
      out.push([k, i, local, role, q]);
    }
  }
  return out;
}
/** The contents hex of a short CBOR byte string item. */
function bstr(item: string): string {
  const b = unhex(item);
  assert.equal(b[0]! >> 5, 2);
  const n = b[0]! & 31;
  return hex(n < 24 ? b.subarray(1) : b.subarray(2));
}

// ---------------------------------------------------------------------------------------------

describe("§42: Pool by hand", () => {
  test("403 octets at the published pin, byte for byte the vector file; the reversed program at its own pin", () => {
    assert.deepEqual([unhex(POOL).length, sha(POOL)], POOL_PIN);
    assert.equal(POOL, POOL_FILE);
    assert.equal(sha(REVERSED), REVERSED_PIN);
  });
  test("the hand model alone: (11,22)'s table and stream; 3,840 clips rows, 5,120 links, 9,216 opened positions and the position column", () => {
    const m = poolModel(11, 22);
    assert.equal(Buffer.from(m.positions).toString("hex"), STREAM_11_22);
    assert.deepEqual(m.clips.map((r, i) => {
      const west = r.roles.find(([o]) => o === 0);
      const east = r.roles.find(([o]) => o === 1);
      return [r.clip.id, west === undefined ? null : west[1], east === undefined ? null : east[1], m.alphabet.ranges[i]];
    }), TABLE_11_22);
    assert.equal(m.comparisons, 4, "e/a, a/a, c/b, c/d; the tail d needs none");
    const models = PAIRS.map(([w, e]) => poolModel(w, e));
    assert.equal(models.reduce((n, x) => n + x.clips.length, 0), 3840);
    assert.equal(models.reduce((n, x) => n + x.clips.reduce((k, r) => k + r.roles.length, 0), 0), 5120);
    assert.equal(models.reduce((n, x) => n + x.alphabet.opened.length, 0), 9216);
    for (let b = 0; b < 5; b += 1) {
      const kept = models.filter((x) => x.clips.some((r) => r.clip === CLIPS[b]));
      assert.equal(kept.length, 768, `bit ${b}`);
      assert.equal(kept.filter((x) => x.clips.find((r) => r.clip === CLIPS[b])!.roles.length === 2).length, 256);
    }
    const [octets, distinct, digest] = column(models.map((x) => Buffer.from(x.positions).toString("hex")));
    assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
    // Positions alone cannot identify a clip: (1,0) and (2,0) share a stream, not an alphabet.
    const [p, q] = [poolModel(1, 0), poolModel(2, 0)];
    assert.deepEqual(p.positions, q.positions);
    assert.notDeepEqual(p.alphabet.alphabet, q.alphabet.alphabet);
  });
});

describe("§42: the example and its level table", () => {
  test("(11,22): six items at the published sizes, equal to §40 at 31 through Candidates; the invocation, evaluation and Replay by hand", () => {
    const x = pair(11, 22).items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    assert.equal(x.invocation, handInvocation());
    assert.equal(x.evaluation, handEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
  });

  test("each level's Invocation and Replay on the same Basis; each verifies offline at its own level only, no callback", () => {
    const x = pair(11, 22).items;
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(x.invocation);
      assert.equal(inv[8], tx("replay"));
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs32(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([unhex(claim.invocation).length, sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyPool(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });
});

describe("§42: the 1,024 reports", () => {
  test("every column concatenated without framing: distinct counts, octets and digests", () => {
    const all = PAIRS.map(([w, e]) => pair(w, e).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((x) => x[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
  });

  test("each pair: actual results against §40's hand rows at the OR; both arguments demanded; the Basis embeds them; invocation, evaluation and Replay by hand", () => {
    for (const [w, e] of PAIRS) {
      const m = poolModel(w, e);
      const { items: x, run } = pair(w, e);
      const results = [...runResults(run).map((r) => [r.label, enc(r.value)]), ["sites", enc(runPath(run).opened.result)]];
      assert.deepEqual(results, [["alphabet", alphabetOutHex(m.alphabet)], ["sites", sitesOutHex(m.alphabet)]], `(${w},${e})`);
      assert.equal(x.invocation, handInvocation({ west: w, east: e }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.replay, handReplay(x.evaluation, x.basis));
      const basis = arrayItems(x.basis);
      assert.deepEqual(arrayItems(basis[6]!), [ar("00", clipsHex(m.west)), ar("01", clipsHex(m.east))], "both operands are demanded");
      assert.equal(basis[10], ar(ar("0e", ar(ar(tx("alphabet"), ALPHA_T))), ar(payloadOf(alphabetOutHex(m.alphabet)))));
      assert.equal(basis[11], ar(ar("0e", ar(ar(tx("sites"), SITES_T))), ar(payloadOf(sitesOutHex(m.alphabet)))));
    }
  });

  test("each pair at Answer and at Candidates: exactly the projection of the Replay run's result", () => {
    for (const [w, e] of PAIRS) {
      const x = pair(w, e).items;
      for (const level of ["answer", "candidates"] as const) {
        const o = poolInputs({ west: w, east: e });
        const r = runCalls(o.selection(), o.args(), ["alphabet"], ["sites"], level, false, null, [], [], [], () => true);
        assert.ok(r.outcome.ok, `(${w},${e}) ${level}`);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), x[level], `(${w},${e}) ${level}`);
      }
    }
  });

  test("each pair calculates from the transported Basis and verifies offline with no store, under its own question only", () => {
    for (const [w, e] of PAIRS) {
      const { items: x } = pair(w, e);
      assert.equal(stage(x.basis, GRAPH), "pass");
      assert.equal(verifyPool(claimOfItems(x), { west: w, east: e }).r.ok, true, `(${w},${e})`);
    }
    assert.equal(verifyPool(claimOfItems(pair(11, 22).items), { west: 22, east: 11 }).r.ok, false, "the swapped arguments are another question");
    assert.equal(verifyPool(claimOfItems(pair(11, 22).items), { west: 9, east: 22 }).r.ok, false, "another question");
  });

  test("each pair through Candidates equals §40 at the bitwise OR", () => {
    const alphabet = new Map<number, Items6>();
    for (const [w, e] of PAIRS) {
      const x = pair(w, e).items;
      const prior = alphabet.get(w | e);
      if (prior === undefined) alphabet.set(w | e, x);
      else assert.deepEqual([x.answer, x.candidates], [prior.answer, prior.candidates], `(${w},${e})`);
    }
    assert.equal(alphabet.size, 32);
    assert.deepEqual(pair(11, 22).items.candidates, pair(31, 0).items.candidates);
  });
});

describe("§42: positions from the real links, on execution and after transport", () => {
  test("all 1,024 runs: both sides, every clips row with its roles, every range and opened row, from the hand model and twice from links", () => {
    const run: string[] = [];
    const calc: string[] = [];
    for (const [w, e] of PAIRS) {
      const m = poolModel(w, e);
      const r = pair(w, e);
      const a = positionsOf(runPath(r.run), m);
      const b = positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m);
      assert.deepEqual(a, m.positions, `run (${w},${e})`);
      assert.deepEqual(b, a, `calculation (${w},${e})`);
      run.push(Buffer.from(a).toString("hex"));
      calc.push(Buffer.from(b).toString("hex"));
    }
    for (const c of [run, calc]) {
      const [octets, distinct, digest] = column(c);
      assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
    }
    assert.equal(run[11 * 32 + 22], STREAM_11_22);
  });

  /** The hand paths at (11,22) for aa/0: positions 0 and 2 through a to both sides, 3 and 5 to east via b, 7 to west via c. */
  const AA0: readonly (readonly [number, number, number, "left" | "right", number])[] = [
    [0, 1, 0, "left", 1], [0, 1, 0, "right", 0], [2, 1, 2, "left", 1], [2, 1, 2, "right", 0],
    [3, 2, 0, "right", 1], [5, 2, 2, "right", 1], [7, 3, 1, "left", 2],
  ];
  test("(11,22): every alphabet row to every supplied row; aa/0 has five occurrences and seven paths; e's empty expansion still leads to west 0", () => {
    const m = poolModel(11, 22);
    const r = pair(11, 22);
    for (const p of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
      assert.deepEqual(pathsFrom(p, 0), AA0, p.name);
      const all = m.alphabet.alphabet.flatMap((_, j) => pathsFrom(p, j));
      // Each opened position appears once per role of its clip: 12 opened rows, 3 of them via a twice.
      assert.equal(all.length, 15);
      assert.ok(all.every(([, i]) => i !== 0), "no element leads to e");
      const opened = p.opened.links();
      assert.ok(opened.kind === "expand");
      assert.deepEqual(opened.ranges[0], [0, 0]);
      assert.deepEqual(p.clips.unionSources(0), [["left", 0]], "e leads to west 0");
      assert.equal(payloadOf(enc(p.clips.inputRow(0))), clipP(CLIPS[0]!));
    }
  });

  test("reversed operands: the same results, the left contributor of a at 0 and the right at 1; (9,22) and west twice", () => {
    const rev = report({ program: REVERSED, west: 11, east: 22 });
    assert.deepEqual([rev.items.answer, rev.items.candidates], [pair(11, 22).items.answer, pair(11, 22).items.candidates]);
    // REVERSED declares west then east as before; its union reads east on the left.
    const mr = poolModel(22, 11, clipsAt(22), clipsAt(11));
    for (const p of [runPath(rev.run), calculationPath(calculated(rev.items.basis, REVERSED_GRAPH))]) {
      assert.deepEqual(positionsOf(p, mr), mr.positions, p.name);
      assert.deepEqual(p.clips.unionSources(1), [["left", 0], ["right", 1]], `${p.name}: a`);
    }
    const nine = pair(9, 22);
    const m9 = poolModel(9, 22);
    assert.deepEqual(m9.clips.map((r) => [r.clip.id, r.roles]), [["e", [[0, 0]]], ["a", [[1, 0]]], ["b", [[1, 1]]], ["c", [[0, 1]]], ["d", [[1, 2]]]]);
    for (const p of [runPath(nine.run), calculationPath(calculated(nine.items.basis, GRAPH))]) assert.deepEqual(positionsOf(p, m9), m9.positions);
    const twice = report({ program: WEST_TWICE, west: 11, east: 22 });
    const mt = poolModel(11, 11);
    assert.deepEqual(mt.clips.map((r) => r.roles), [[[0, 0], [1, 0]], [[0, 1], [1, 1]], [[0, 2], [1, 2]]]);
    assert.deepEqual([twice.items.answer, twice.items.candidates], [report({ west: 11, east: 0 }).items.answer, report({ west: 11, east: 0 }).items.candidates]);
    for (const p of [runPath(twice.run), calculationPath(calculated(twice.items.basis, TWICE_GRAPH))]) {
      assert.deepEqual(positionsOf(p, mt), mt.positions, p.name);
      assert.equal(p.clips.input, p.clips.rightInput, `${p.name}: one bound input fills both roles`);
    }
  });

  test("west twice demands west alone: east stays in the Invocation; adding it to the Basis or dropping west defeats calculation, even on empty inputs", () => {
    for (const [w, e] of [[11, 22], [0, 0]] as const) {
      const x = report({ program: WEST_TWICE, west: w, east: e }).items;
      assert.equal(arrayItems(x.invocation)[5], ar(clipsHex(clipsAt(w)), clipsHex(clipsAt(e))), "both arguments are in the Invocation");
      const top = arrayItems(x.basis);
      assert.deepEqual(arrayItems(top[6]!), [ar("00", clipsHex(clipsAt(w)))], "only west is demanded");
      assert.equal(stage(x.basis, TWICE_GRAPH), "pass");
      top[6] = ar(ar("00", clipsHex(clipsAt(w))), ar("01", clipsHex(clipsAt(e))));
      assert.notEqual(stage(ar(...top), TWICE_GRAPH), "pass", `(${w},${e}): east added`);
      top[6] = ar();
      assert.notEqual(stage(ar(...top), TWICE_GRAPH), "pass", `(${w},${e}): west dropped`);
    }
  });
});

describe("§42: the substituted Basis and the edited sites", () => {
  const x = () => pair(11, 22).items;
  test("(9,22)'s Basis under (11,22)'s invocation and evaluation: calculation recovers the single role at a; verification fails", () => {
    const b9 = pair(9, 22).items.basis;
    const claim = claimOf(x().evaluation, b9, x().invocation);
    assert.equal(claim.replay, handReplay(x().evaluation, b9));
    assert.notEqual(sha(claim.replay), sha(x().replay));
    const p = calculationPath(calculated(b9, GRAPH));
    assert.deepEqual(p.clips.unionSources(1), [["right", 0]], "only east supplies a now");
    assert.deepEqual(positionsOf(p, poolModel(9, 22)), poolModel(9, 22).positions);
    assert.equal(verifyPool(claim).r.ok, false);
  });

  test("remove b's three sites from the candidate result: the alphabet agrees; calculation and verification fail on the edited Basis", () => {
    const top = arrayItems(x().basis);
    const [type, record] = arrayItems(top[11]!);
    const [rows] = arrayItems(record!);
    const b = CLIPS[2]!;
    const kept = arrayItems(rows!).filter((e) => arrayItems(e)[0] !== clipP(b));
    assert.equal(arrayItems(rows!).length - kept.length, 3);
    top[11] = ar(type!, ar(ar(...kept)));
    const edited = ar(...top);
    assert.equal(top[10], arrayItems(x().basis)[10], "the alphabet still agrees");
    assert.equal(stage(edited, GRAPH), "fail");
    const claim = claimOf(x().evaluation, edited, x().invocation);
    assert.equal(claim.replay, handReplay(x().evaluation, edited));
    assert.equal(verifyPool(claim).r.ok, false);
  });
});
