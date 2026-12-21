// Slice 3.58 (docs/alg2/3-58-bytes.md), evidence 1: Alphabet of vectors/alg2/replay.md §40, rebuilt
// byte for byte, its 32 reports and seven concatenations, the example and level table, offline
// verification at each level, actual Answer and Candidates runs, the substituted Basis, both edits
// of sites, the omitted argument and the bad designation, and the positions recovered twice from
// the real links, on execution and after transport. Every expected figure is derived before the
// witness runs: the program by the hand encoder of ./alphabet-fixture.ts, every row, contributor and
// position by its hand model (which reproduces §40's published position digest on its own), the
// invocation, evaluation and Replay by hand, and the remaining items from §40's published digests.
//
// Which positions supplied the same octet? Each alphabet row is followed to its opened rows, each to
// its clip and local List position, and that octet is compared with the clip's actual contents.
// What distinguishes an empty clip from a missing one? e opens to an empty range at its own clips
// position; at mask 30 e is absent and every later position moves.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { runInstruction, runResults, type ProgramRun } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { checkExpression, encodeValuePair, makeValue, runExpression, type OperationRun, type Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import {
  ALPHA_T, ALPHABET, ALPHABET_FILE, ALPHABET_PIN, alphabetInputs, alphabetModel, alphabetRun, alphaRowP, alphabetOutHex, ar, claimOfItems, clipP,
  CLIPS, clipsHex, column, handEvaluation, handInvocation, handReplay, hex, itemsOf, listHex, MASKS, numP,
  sha, sitesOutHex, SITES_T, sized, tx, unhex, verifyAlphabet, type AlphabetModel, type AlphabetRun, type Clip, type Items6,
} from "./alphabet-fixture.ts";

/** §40's example at mask 31: [octets, SHA-256]. */
const EXAMPLE = {
  answer: [102, "f804a67d9ce9fa807f80070d701e9e5d2282abdaac134fe6a247980af36db649"],
  candidates: [382, "a469db88e63a49fa35c910c472591ed7d82429cee925fd7aa63135b7bf8b2089"],
  invocation: [155, "288ca95334183a9779e828d41268b4a61de3c4754cb9744530b0c16645cb6aa4"],
  evaluation: [76, "326d3e5015316201a37e3c3723725fcfed7ca81c9954ad87056e207605a56e51"],
  basis: [482, "06a4a42aacfdaa1015836e25fddf4f1c6042167f723fa893e4ef05697941d039"],
  replay: [98, "b99b2859af8410f4fcefc36423162eae345f550c9185fa3bcc68b7400b88080e"],
} as const;
/** §40's concatenations: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [4, 2996, "28f6e11c48782be523e8407b165b2a7d2ccca1550b0b99ad0f982377f42d39b3"],
  candidates: [16, 8468, "5c801f3f0ff098872b38089c6b9796b510b8fd78ebd0c798764063ac804a48f0"],
  invocation: [32, 4144, "830b49527f1083f2ac4ede5908b3ef63f4fc810a2e2e43278a654422578acf07"],
  evaluation: [32, 2432, "c36208004da75bb9222bfbaf097017c031f6fabfb76f4ceb5c2d5c96676095e0"],
  basis: [32, 10852, "a1acbe08a67e9aaccc35bc1a6012010a9b39b9cb953dab4536c85b3c439c9a40"],
  replay: [32, 3136, "228ca24472cda8745639f66c85e7bc48dc9cbb88972865bec29e08d12efa33f1"],
  positions: [22, 808, "5c63561e6b8e9e56fefd67e3cadc00eb38a7a58ce144e439ba48c52e55555300"],
} as const;
/** §40's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [155, "f95a5fb6a6266e97f9e92131b37a2c03b2da7ed8e933e22fc5d88dd39b4aecc0", "965ad657c0b8148212bbb2010ca1af3b196f040945f9734569019f778ac87415"],
  candidates: [159, "0268964fdaaa36489156fc03fa2032bd04106d3f483bbffd561407bd42c24a8c", "7bdf8bd8adf67f6164e2061a19485f720cfcee5f80e50a75f13adcbe582181bb"],
  basis: [154, "f655beecd73cb02aa9c35be72c41a0d9c718c213fb0f06dcdc937a262f0589cd", "0de32583e18c4eba7d789b9342e9b8d60a76d7e36513f1fe5af079a7716b18f3"],
  replay: [155, "288ca95334183a9779e828d41268b4a61de3c4754cb9744530b0c16645cb6aa4", "b99b2859af8410f4fcefc36423162eae345f550c9185fa3bcc68b7400b88080e"],
} as const;
type Level = keyof typeof LEVELS;
/** §40's stream at mask 31, as printed. */
const STREAM_31 = `05 00 03 03 03 03 04
  05 00 01 00 02 01 02 03 02 00 05 02 02 07 03 01
  04 01 01 01 04 02 01 06 03 00 08 03 02
  02 09 04 00 0b 04 02
  01 0a 04 01`.replace(/\s+/g, "");
/** §40's Replay after substituting mask 30's Basis under 31's invocation and evaluation. */
const SUBSTITUTED_REPLAY = "76407389e70012c51e50f4ce8805a5af7a3049caf8932cf5cd3139368fcd1ef0";

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
/** The octets of a short CBOR byte string item (fewer than 256 octets here). */
function bstrOctets(item: string): number[] {
  const b = unhex(item);
  assert.equal(b[0]! >> 5, 2, "a byte string");
  const n = b[0]! & 31;
  const start = n < 24 ? 1 : 2;
  const length = n < 24 ? n : b[1]!;
  assert.equal(n <= 24, true);
  assert.equal(b.length, start + length);
  return [...b.subarray(start)];
}
/** The payload of a pair, after the pair head and the type. */
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const cache = new Map<string, { items: Items6; run: ProgramRun }>();
function report(o: AlphabetRun = {}) {
  const k = JSON.stringify(o);
  if (!cache.has(k)) {
    const p = alphabetRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    // Alphabet has no slots: no route and no decision is ever asked for.
    assert.deepEqual([p.log, p.seen.length], [[], 1], "one authorization of the use, no route");
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run });
  }
  return cache.get(k)!;
}
const GRAPH = graphOf(ALPHABET, []);
/** The operation of an executed instruction. */
function opAt(run: ProgramRun, k: number): OperationRun {
  const x = runInstruction(run, k);
  assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
  return x.operation;
}

// ---------------------------------------------------------------------------------------------
// The selected List of one actual input row, by a separate standalone selection

const SELECT = (() => {
  const r = checkExpression(["field", ["field", ["row"], "data"], "octets"], { kind: "record", fields: [["data", { kind: "bytes" }], ["id", { kind: "text" }]] }, []);
  assert.ok(r.ok);
  return r.expression;
})();
function selectedOf(row: Value): string {
  const r = runExpression(SELECT, row, []);
  assert.ok(r.ok);
  return enc(r.value);
}

// ---------------------------------------------------------------------------------------------
// Links on one path

interface Path { readonly name: string; readonly opened: OperationRun; readonly used: OperationRun }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null);
    return x.operation;
  };
  return { name: "run", opened: op(0), used: op(1) };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  return { name: "calculation", opened: op(0), used: op(1) };
}

/**
 * The position octets of one path from its links alone. Every clip: its actual row, its selected
 * List (by a separate selection on that actual row), its range and each opened row in it. Then every
 * alphabet row in result order, each contributor followed through sites to its clip and local
 * position, comparing the media and the octet with the clip's actual contents at that position.
 */
function positionsOf(p: Path, m: AlphabetModel): number[] {
  const opened = p.opened.links();
  const used = p.used.links();
  assert.ok(opened.kind === "expand" && used.kind === "project");
  assert.equal(opened.opens, "list");
  assert.equal(enc(p.opened.input), clipsHex(m.clips), `${p.name}: clips`);
  assert.equal(p.opened.inputSize, m.clips.length);
  const out: number[] = [p.opened.inputSize];
  const lists: string[] = [];
  for (let i = 0; i < p.opened.inputSize; i += 1) {
    const clip = m.clips[i]!;
    const row = p.opened.inputRow(i);
    assert.equal(payloadOf(enc(row)), clipP(clip), `${p.name}: clip ${i}`);
    const list = selectedOf(row);
    assert.equal(list, listHex(clip), `${p.name}: the selected List of clip ${i}`);
    lists.push(list);
    const range: readonly [number, number] = opened.ranges[i]!;
    const start: number = range[0];
    const end: number = range[1];
    const items = arrayItems(payloadOf(list));
    assert.equal(end - start, items.length, `${p.name}: range ${i} is the List's length`);
    assert.deepEqual([start, end], m.ranges[i]);
    out.push(end - start);
    for (let k = start; k < end; k += 1) {
      const [input, local]: readonly [number, number | null] = opened.sources[k]!;
      assert.deepEqual([input, local], [i, k - start], `${p.name}: opened ${k} → clip ${i} at ${k - start}`);
      assert.equal(payloadOf(enc(p.opened.resultRow(k))), ar(clipP(clip), numP(local!), items[local!]!), `${p.name}: opened ${k}`);
    }
  }
  assert.equal(enc(p.used.input), sitesOutHex(m), `${p.name}: sites`);
  out.push(p.used.resultSize);
  for (let j = 0; j < p.used.resultSize; j += 1) {
    const a = m.alphabet[j]!;
    assert.equal(payloadOf(enc(p.used.resultRow(j))), alphaRowP(a), `${p.name}: alphabet ${j}`);
    const contributors: number[] = used.contributors[j]!;
    out.push(contributors.length);
    for (const k of contributors) {
      assert.equal(enc(p.used.inputRow(k)), enc(p.opened.resultRow(k)), `${p.name}: sites ${k}`);
      const source: readonly [number, number | null] = opened.sources[k]!;
      const i: number = source[0];
      const local: number | null = source[1];
      assert.ok(local !== null);
      out.push(k, i, local);
      // The hops: the alphabet row's media is the clip's media; its value is the clip's octet there.
      const clipRow = arrayItems(payloadOf(enc(p.opened.inputRow(i))));
      const [media, contents] = arrayItems(clipRow[0]!);
      assert.equal(media, tx(a.media), `${p.name}: media of clip ${i}`);
      assert.equal(bstrOctets(contents!)[local], a.value, `${p.name}: octet ${local} of clip ${i}`);
      assert.equal(arrayItems(payloadOf(lists[i]!))[local], numP(a.value));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

describe("§40: Alphabet by hand", () => {
  test("341 octets at the published pin; byte for byte the vector file", () => {
    assert.deepEqual([unhex(ALPHABET).length, sha(ALPHABET)], ALPHABET_PIN);
    assert.equal(ALPHABET, ALPHABET_FILE);
  });
  test("the hand model alone: §40's stream and table at 31, 192 opened rows, 16 empty selections, 88 alphabet rows and the position column", () => {
    const models = MASKS.map((mask) => alphabetModel(mask));
    assert.equal(Buffer.from(models[31]!.positions).toString("hex"), STREAM_31);
    assert.deepEqual(models[31]!.alphabet.map((a) => [a.media, a.value, a.contributors]),
      [["aa", 0, [0, 2, 3, 5, 7]], ["aa", 255, [1, 4, 6, 8]], ["z", 0, [9, 11]], ["z", 255, [10]]]);
    assert.deepEqual(models[31]!.ranges, [[0, 0], [0, 3], [3, 6], [6, 9], [9, 12]]);
    assert.equal(models.reduce((n, m) => n + m.opened.length, 0), 192);
    assert.equal(models.reduce((n, m) => n + m.ranges.filter(([s, e]) => s === e).length, 0), 16);
    assert.equal(models.reduce((n, m) => n + m.alphabet.length, 0), 88);
    assert.equal(models.filter((m) => m.alphabet.some((a) => a.media === "aa")).length, 28);
    assert.equal(models.filter((m) => m.alphabet.some((a) => a.media === "z")).length, 16);
    const [octets, distinct, digest] = column(models.map((m) => Buffer.from(m.positions).toString("hex")));
    assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
  });
});

describe("§40: the example and its level table", () => {
  test("mask 31: six items at the published sizes; the invocation, evaluation and Replay by hand", () => {
    const x = report().items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    assert.equal(x.invocation, handInvocation());
    assert.equal(x.evaluation, handEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
  });

  test("each level's Invocation and Replay on the same Basis; each verifies offline at its own level only, no callback", () => {
    const x = report().items;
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
      for (const chosen of claims.keys()) assert.equal(verifyAlphabet(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });
});
const bs32 = (h: string) => "5820" + h;

describe("§40: the 32 reports", () => {
  test("every column concatenated without framing: distinct counts, octets and digests", () => {
    const all = MASKS.map((mask) => report({ mask }).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((x) => x[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
  });

  test("each run: actual results against the hand rows; the Basis embeds them; invocation, evaluation and Replay by hand", () => {
    for (const mask of MASKS) {
      const m = alphabetModel(mask);
      const { items: x, run } = report({ mask });
      const results = [...runResults(run).map((r) => [r.label, enc(r.value)]), ["sites", enc(runPath(run).opened.result)]];
      assert.deepEqual(results, [["alphabet", alphabetOutHex(m)], ["sites", sitesOutHex(m)]], `mask ${mask}`);
      assert.equal(x.invocation, handInvocation({ mask }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.replay, handReplay(x.evaluation, x.basis));
      const basis = arrayItems(x.basis);
      assert.equal(basis[10], ar(ar("0e", ar(ar(tx("alphabet"), ALPHA_T))), ar(payloadOf(alphabetOutHex(m)))));
      assert.equal(basis[11], ar(ar("0e", ar(ar(tx("sites"), SITES_T))), ar(payloadOf(sitesOutHex(m)))));
    }
  });

  test("each mask at Answer and at Candidates: exactly the projection of the Replay run's result", () => {
    for (const mask of MASKS) {
      const x = report({ mask }).items;
      for (const level of ["answer", "candidates"] as const) {
        const o = alphabetInputs({ mask });
        const r = runCalls(o.selection(), o.args(), ["alphabet"], ["sites"], level, false, null, [], [], [], () => true);
        assert.ok(r.outcome.ok, `${mask} ${level}`);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), x[level], `${mask} ${level}`);
      }
    }
  });

  test("each run calculates from the transported Basis and verifies offline with no callback, at its own question only", () => {
    for (const mask of MASKS) {
      const { items: x } = report({ mask });
      assert.equal(stage(x.basis, GRAPH), "pass");
      assert.equal(verifyAlphabet(claimOfItems(x), { mask }).r.ok, true, `mask ${mask}`);
    }
    assert.equal(verifyAlphabet(claimOfItems(report().items), { mask: 30 }).r.ok, false, "another question");
  });

  test("masks 2, 4 and 8 agree at Answer and differ at Candidates; a and b differ in id, c reverses which value repeats", () => {
    const xs = [2, 4, 8].map((mask) => report({ mask }).items);
    assert.equal(new Set(xs.map((x) => x.answer)).size, 1);
    assert.equal(new Set(xs.map((x) => x.candidates)).size, 3);
    assert.equal(xs[0]!.answer, ar(...arrayItems(xs[0]!.answer)));
    const [a, b, c] = [2, 4, 8].map((mask) => alphabetModel(mask));
    assert.deepEqual([a!.alphabet, b!.alphabet, c!.alphabet].map((x) => x.map((r) => [r.media, r.value, r.contributors])),
      [[["aa", 0, [0, 2]], ["aa", 255, [1]]], [["aa", 0, [0, 2]], ["aa", 255, [1]]], [["aa", 0, [1]], ["aa", 255, [0, 2]]]]);
  });

  test("masks 30 and 31 agree through Candidates; only 31 has a clip whose selected List is empty, and its later positions shift by one", () => {
    const [x30, x31] = [30, 31].map((mask) => report({ mask }).items);
    assert.deepEqual([x30!.answer, x30!.candidates], [x31!.answer, x31!.candidates]);
    for (const k of ["invocation", "evaluation", "basis", "replay"] as const) assert.notEqual(x30![k], x31![k], k);
    for (const [mask, empties] of [[30, 0], [31, 1]] as const) {
      const ranges = runPath(report({ mask }).run).opened.links();
      assert.ok(ranges.kind === "expand");
      assert.equal(ranges.ranges.filter(([s, e]) => s === e).length, empties);
      assert.deepEqual(ranges.sources.map(([i]) => i), mask === 30 ? [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3] : [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4]);
    }
  });

  test("repeated and reversed delivery of the clips gives the same argument, the same six items and the same links", () => {
    const type = { kind: "set" as const, of: { kind: "record" as const, fields: [["data", { kind: "bytes" as const }], ["id", { kind: "text" as const }]] as [string, never][] } };
    const input = (c: Clip) => [["id", { kind: "text", value: c.id }], ["data", { kind: "bytes", media: c.media, contents: Buffer.from(c.contents, "hex") }]];
    const delivered = [...CLIPS].reverse().flatMap((c, i) => (i % 2 === 0 ? [input(c), input(c)] : [input(c)]));
    const v = makeValue(type, delivered);
    assert.ok(v.ok);
    assert.equal(enc(v.value), clipsHex(CLIPS));
    const p = alphabetRun({});
    const q = (() => {
      const o = alphabetInputs({});
      return { ...o, args: () => [["clips", v.value]] as [string, Value][] };
    })();
    const r = retain(q);
    assert.deepEqual(itemsOf(r), itemsOf(p));
    assert.ok(r.r.outcome.ok && p.r.outcome.ok);
    for (const k of [0, 1]) {
      assert.deepEqual(opAt(r.r.outcome.run, k).links(), opAt(p.r.outcome.run, k).links());
    }
  });
});

describe("§40: positions from the real links, on execution and after transport", () => {
  test("all 32 runs: from each alphabet row through sites, the clip row, the selected List, the range and the local position; every empty selection", () => {
    const run: number[][] = [];
    const calc: number[][] = [];
    for (const mask of MASKS) {
      const m = alphabetModel(mask);
      const r = report({ mask });
      const a = positionsOf(runPath(r.run), m);
      const b = positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m);
      assert.deepEqual(a, m.positions, `run ${mask}`);
      assert.deepEqual(b, a, `calculation ${mask}`);
      run.push(a);
      calc.push(b);
    }
    for (const c of [run, calc]) {
      const [octets, distinct, digest] = column(c.map((p) => Buffer.from(p).toString("hex")));
      assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
    }
    assert.equal(Buffer.from(run[31]!).toString("hex"), STREAM_31);
  });
});

describe("§40: the substituted Basis, edited sites, the omitted argument and the designation", () => {
  const x = () => report().items;
  test("mask 30's Basis under 31's invocation and evaluation: the published Replay; four clips and no empty selection; verification fails", () => {
    const b30 = report({ mask: 30 }).items.basis;
    const claim = claimOf(x().evaluation, b30, x().invocation);
    assert.equal(claim.replay, handReplay(x().evaluation, b30));
    assert.equal(sha(claim.replay), SUBSTITUTED_REPLAY);
    const p = calculationPath(calculated(b30, GRAPH));
    const links = p.opened.links();
    assert.ok(links.kind === "expand");
    assert.equal(p.opened.inputSize, 4);
    assert.equal(links.ranges.filter(([s, e]) => s === e).length, 0);
    assert.deepEqual(positionsOf(p, alphabetModel(30)), alphabetModel(30).positions);
    assert.equal(verifyAlphabet(claim).r.ok, false);
  });

  /** Replace the sites rows alone (Basis item 11), preserving row order. */
  const editSites = (f: (rows: string[]) => string[]) => {
    const top = arrayItems(x().basis);
    const [type, record] = arrayItems(top[11]!);
    const [rows] = arrayItems(record!);
    top[11] = ar(type!, ar(ar(...f(arrayItems(rows!)))));
    return ar(...top);
  };
  const A = CLIPS[1]!;
  const A2 = ar(clipP(A), numP(2), numP(0));
  test("remove position 2 of a, or change its value to 255: canonical order kept, fresh digests; calculation and verification fail", () => {
    const rows = arrayItems(payloadOf(sitesOutHex(alphabetModel(31))));
    assert.equal(rows[2], A2);
    const edits = [
      editSites((r) => r.filter((e) => e !== A2)),
      editSites((r) => r.map((e) => (e === A2 ? ar(clipP(A), numP(2), numP(255)) : e))),
    ];
    for (const edited of edits) {
      assert.notEqual(edited, x().basis);
      // The edited rows stay in typed order: the left row and position are unchanged.
      assert.equal(stage(edited, GRAPH), "fail");
      const claim = claimOf(x().evaluation, edited, x().invocation);
      assert.equal(claim.replay, handReplay(x().evaluation, edited));
      assert.equal(verifyAlphabet(claim).r.ok, false);
    }
  });

  test("removing the clips argument at mask 0 fails the input check", () => {
    const top = arrayItems(report({ mask: 0 }).items.basis);
    assert.deepEqual(arrayItems(top[6]!), [ar("00", clipsHex([]))]);
    top[6] = ar();
    assert.equal(stage(ar(...top), GRAPH), "inputs");
  });

  test("selecting sites alone and designating alphabet gives invalid-binding at the root", () => {
    const p = alphabetRun({ answers: ["sites"], candidates: ["alphabet"] });
    assert.equal(refusal(p.r.outcome), "invalid-binding []");
  });
});
