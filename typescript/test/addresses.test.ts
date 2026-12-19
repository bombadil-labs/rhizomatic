// Slice 3.57 (docs/alg2/3-57-occurrences.md), evidence 1: Addresses of vectors/alg2/replay.md §38,
// rebuilt byte for byte, its 256 reports and seven concatenations, the example and level table,
// offline verification at each level, the edited Bases and selections, the constant controls and the
// positions recovered twice from the real links, on execution and after transport. Every expected
// figure is derived before the witness runs: the program by the hand encoder of
// ./addresses-fixture.ts, every row, producer and position by its hand model (which reproduces §38's
// published position digest on its own), the invocation, evaluation and Replay by hand, and the
// remaining items from §38's published digests.
//
// Can a reader form an address without consulting the author? Every Some row comes from the Ref and
// the integer alone: (a,4) and (a,U) survive although a has four pointers, and no step reads a body.
// Which proposals formed no address? The two producers of the single None row, followed to an empty
// range of the expansion.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runInstruction, runResults, type ProgramRun } from "../src/program.ts";
import { encodeValuePair, type OperationRun, type Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import {
  A_REF, ADDRESSES, ADDRESSES_FILE, ADDRESSES_PIN, addressesInputs, addressesModel, addressesRun, ar, askedAt, askedHex, bs, claimOfItems, column, F_REF,
  handEvaluation, handInvocation, handReplay, int, itemsOf, MASKS, occHex, PLACES_T, placesOutHex, PROPOSALS, rat, refsOutHex, sha, sized, tx, U, unhex,
  valueOf, verifyAddresses, hex, type AddressesModel, type AddressesRun, type Items6, type Proposal,
} from "./addresses-fixture.ts";

const EXAMPLE = {
  answer: [130, "f865a59c1fdc00cc7198a4e79b33846b06d4f8c3993000f899e057fbc60fe739"],
  candidates: [410, "a94938c4d93847ee8b8d991c5dc2e60bf00dcfa913df6f08fc9c524a8b6ef281"],
  invocation: [423, "a65179042340fa32eaacbc2f90a85b062b3027c95f6c505a1e7d075fff2cd2e3"],
  evaluation: [76, "74f06efb898f5febdbb4414c3e27f9139f1105d90c63daa4e409373f26a128de"],
  basis: [778, "37f1a5949a487e1d3b069090532fb5279199f7c1f243564e0562d0741c18b891"],
  replay: [98, "9bd342064ffc05eb61b74a0115b4b7217374f77177f825737cef30999d5136c4"],
} as const;
/** §38's concatenations: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [4, 28520, "800b405a5ec5f6a3d82710cc6ebf59ef0537823f05e9dd9fe80eabe062546359"],
  candidates: [64, 69736, "4d1ecfeb004bfe388875815f299786c89864aa2f52bb6dc5decf838ab669f86b"],
  invocation: [256, 68096, "7eb61403c9ef2f691c2e57b9a2a830331c42316ca4614a6542c22b55a4abf4be"],
  evaluation: [256, 19456, "39dac3eadee52daff0ee71612c877c77c4c0c3b452abc63ec6f13779d10b77a9"],
  basis: [256, 123752, "408fafe03d38a30cfe7724af17c41c65658dac7544855390d1f3f0b04aa28f3e"],
  replay: [256, 25088, "3ceb45c85f463c7d9b9a5a2023796cfd222799648357e5f21f25c02033d52880"],
  positions: [64, 4216, "e29520c8eddca3c8ac2c325d16340fb7b64ac5bc4d6fe925c437de2e4f630eec"],
} as const;
/** §38's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [423, "dd4ed33d5b0ad837a4ea1f35b04e94f29e2cf4150f819bb88fa213c4b4566fb4", "9780816b28dc230d126c5a33df8f49b491c1d1a3873eca6cf6449fad7250b1a5"],
  candidates: [427, "7ab1ecc210c64583770f1ac3b1eea2c6d4397650ff786f0ba92b91e4614d93ce", "38e270edfda1beeb7018b19a746d49aca374df0970f80e2107cf818f5f91f30d"],
  basis: [422, "9a5041a9473c1e021f061bae8fec3b7fc9063081899e31d725657e27ca92e476", "2fe7673c7d8a7540b2edd53bdee732a8383fae376fe267c1245dd6878c26b92c"],
  replay: [423, "a65179042340fa32eaacbc2f90a85b062b3027c95f6c505a1e7d075fff2cd2e3", "9bd342064ffc05eb61b74a0115b4b7217374f77177f825737cef30999d5136c4"],
} as const;
type Level = keyof typeof LEVELS;

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
/** The payload of a pair, after the pair head and the type. */
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const cache = new Map<string, { items: Items6; run: ProgramRun }>();
function report(o: AddressesRun = {}) {
  const k = JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v));
  if (!cache.has(k)) {
    const p = addressesRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    // Addresses has no slots: no route and no decision is ever asked for.
    assert.deepEqual([p.log, p.seen.length], [[], 1], "one authorization of the use, no route");
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run });
  }
  return cache.get(k)!;
}
const GRAPH = graphOf(ADDRESSES, []);

/** The hand payload of a formed row, an opened row, a parts row and an asked row. */
const formedRowHex = (m: AddressesModel, j: number) => {
  const a = m.formed[j]!.address;
  return ar(a === null ? ar() : ar(occHex(a)));
};
const askedRowHex = ([p, r]: Proposal) => ar(ar(int(p.n), int(p.d)), bs(r));

// ---------------------------------------------------------------------------------------------
// Links on one path

/** The four operation runs of a path: formed, opened, parts and owners. */
interface Path { readonly name: string; readonly formed: OperationRun; readonly opened: OperationRun; readonly parts: OperationRun; readonly owners: OperationRun }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null);
    return x.operation;
  };
  return { name: "run", formed: op(0), opened: op(1), parts: op(2), owners: op(3) };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  return { name: "calculation", formed: op(0), opened: op(1), parts: op(2), owners: op(3) };
}

/**
 * The position octets of one path from its links alone: the None row's producers, then per owner in
 * result order its contributors, each followed through parts, the expansion and formed to its asked
 * row. Every hop compares the actual row with the hand row.
 */
function positionsOf(p: Path, m: AddressesModel): number[] {
  const formed = p.formed.links();
  const opened = p.opened.links();
  const parts = p.parts.links();
  const owners = p.owners.links();
  assert.ok(formed.kind === "project" && opened.kind === "expand" && parts.kind === "project" && owners.kind === "project");
  // A separate model of the input: the bound asked rows are exactly the masked proposals, in order.
  assert.equal(enc(p.formed.input), askedHex(m.asked), `${p.name}: asked`);
  assert.deepEqual(formed.contributors, m.formed.map((x) => x.producers), `${p.name}: formed → asked`);
  assert.equal(opened.opens, "option");
  const sources: readonly (readonly [number, number | null])[] = opened.sources;
  assert.equal(p.opened.inputSize, m.formed.length);
  // Each formed row's range: empty for None, one row for Some.
  let next = 0;
  const ranges = m.formed.map((x) => {
    const r: [number, number] = [next, next + (x.address === null ? 0 : 1)];
    next = r[1];
    return r;
  });
  assert.deepEqual(opened.ranges, ranges, `${p.name}: expansion ranges`);
  assert.deepEqual(opened.sources.map(([i]) => i), m.opened, `${p.name}: opened → formed`);
  assert.deepEqual(parts.contributors, m.parts.map((x) => [x.opened]), `${p.name}: parts → opened`);
  const none = m.formed.findIndex((x) => x.address === null);
  const out: number[] = [];
  if (none < 0) out.push(0);
  else {
    // None: its empty range, and each of its inputs, which formed no address.
    const [start, end] = opened.ranges[none]!;
    assert.equal(start, end, `${p.name}: None opens to no rows`);
    assert.equal(payloadOf(enc(p.formed.resultRow(none))), ar(ar()), `${p.name}: the None row`);
    const producers = formed.contributors[none]!;
    out.push(producers.length, ...producers);
    for (const i of producers) {
      assert.equal(payloadOf(enc(p.formed.inputRow(i))), askedRowHex(m.asked[i]!));
      const [position] = m.asked[i]!;
      assert.ok(position.d !== 1n || position.n < 0n, "the model forms no address here either");
    }
  }
  out.push(p.owners.resultSize);
  for (let j = 0; j < p.owners.resultSize; j += 1) {
    const contributors: number[] = owners.contributors[j]!;
    out.push(contributors.length);
    const ref = m.owners[j]!.ref;
    assert.equal(payloadOf(enc(p.owners.resultRow(j))), ar(bs(ref)), `${p.name}: owner ${j}`);
    for (const k of contributors) {
      const o: number = parts.contributors[k]![0]!;
      const source: readonly [number, number | null] = sources[o]!;
      const f = source[0];
      const at = source[1];
      assert.equal(at, null, "an Option opens without an item position");
      const producers: number[] = formed.contributors[f]!;
      assert.equal(producers.length, 1);
      const i = producers[0]!;
      out.push(k, o, f, i);
      // Each hop: places row, expansion row, the full Option of formed and the asked input.
      const address: readonly [string, bigint] = m.formed[f]!.address!;
      assert.equal(payloadOf(enc(p.parts.resultRow(k))), ar(bs(ref), ar(int(address[1]), "01")), `${p.name}: places ${k}`);
      assert.equal(payloadOf(enc(p.opened.resultRow(o))), ar(formedRowHex(m, f), occHex(address)), `${p.name}: opened ${o}`);
      assert.equal(enc(p.parts.inputRow(o)), enc(p.opened.resultRow(o)));
      assert.equal(payloadOf(enc(p.formed.resultRow(f))), formedRowHex(m, f), `${p.name}: formed ${f}`);
      assert.equal(enc(p.opened.inputRow(f)), enc(p.formed.resultRow(f)));
      assert.equal(payloadOf(enc(p.formed.inputRow(i))), askedRowHex(m.asked[i]!), `${p.name}: asked ${i}`);
      assert.equal(address[0], m.asked[i]![1]);
      assert.equal(address[1], m.asked[i]![0].n);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

describe("§38: Addresses by hand", () => {
  test("467 octets at the published pin; byte for byte the vector file", () => {
    assert.deepEqual([unhex(ADDRESSES).length, sha(ADDRESSES)], ADDRESSES_PIN);
    assert.equal(ADDRESSES, ADDRESSES_FILE);
  });
  test("the hand model alone: §38's stream at 255, 192 None rows, 256 None contributions, 768 opened rows and the position column", () => {
    const models = MASKS.map((mask) => addressesModel(mask));
    assert.equal(Buffer.from(models[255]!.positions).toString("hex"),
      "02 00 04 02 01 00 00 01 01 05 01 01 02 02 02 02 03 03 03 03 04 05 04 04 05 06 05 05 06 07".replace(/ /g, ""));
    assert.equal(models.filter((m) => m.formed.some((x) => x.address === null)).length, 192);
    assert.equal(models.reduce((n, m) => n + (m.formed.find((x) => x.address === null)?.producers.length ?? 0), 0), 256);
    assert.equal(models.reduce((n, m) => n + m.opened.length, 0), 768);
    const [octets, distinct, digest] = column(models.map((m) => Buffer.from(m.positions).toString("hex")));
    assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
    // The formed rows at full mask in §38's table order.
    assert.deepEqual(models[255]!.formed.map((x) => x.producers), [[0, 4], [1], [2], [3], [5], [6], [7]]);
    assert.deepEqual(models[255]!.formed.slice(1).map((x) => x.address), [[F_REF, 0n], [A_REF, 0n], [A_REF, 1n], [A_REF, 3n], [A_REF, 4n], [A_REF, U]]);
  });
});

describe("§38: the example and its level table", () => {
  test("mask 255: six items at the published sizes; the invocation, evaluation and Replay by hand", () => {
    const x = report().items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    assert.equal(x.invocation, handInvocation());
    assert.equal(x.evaluation, handEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    // Mapping 3/2 to 3 would leave all six items unchanged because (a,3) already exists.
    // Check the two affected producer lists on both paths before trying smaller masks.
    for (const p of [runPath(report().run), calculationPath(calculated(x.basis, GRAPH))]) {
      const links = p.formed.links();
      assert.ok(links.kind === "project");
      assert.deepEqual(links.contributors[0], [0, 4], `${p.name}: both invalid proposals give None`);
      assert.deepEqual(links.contributors[4], [5], `${p.name}: only position 3 gives Some(a,3)`);
    }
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
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([unhex(claim.invocation).length, sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyAddresses(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });
});

describe("§38: the 256 reports", () => {
  test("every column concatenated without framing: distinct counts, octets and digests", () => {
    const all = MASKS.map((mask) => report({ mask }).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((x) => x[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
  });

  test("each run: actual results against the hand rows, Answer and Candidates their projections, invocation and evaluation by hand", () => {
    for (const mask of MASKS) {
      const m = addressesModel(mask);
      const { items: x, run } = report({ mask });
      const results = [...runResults(run).map((r) => [r.label, enc(r.value)]), ["places", enc(runPath(run).parts.result)]];
      assert.deepEqual(results, [["refs", refsOutHex(m)], ["places", placesOutHex(m)]], `mask ${mask}`);
      assert.equal(x.invocation, handInvocation({ mask }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.replay, handReplay(x.evaluation, x.basis));
      // The two embedded pairs of the Basis are those results, by field name (14 §1).
      const basis = arrayItems(x.basis);
      assert.equal(basis[10], ar(ar("0e", ar(ar(tx("refs"), arrayItems(refsOutHex(m))[0]!))), ar(arrayItems(refsOutHex(m))[1]!)));
      assert.equal(basis[11], ar(ar("0e", ar(ar(tx("places"), PLACES_T))), ar(arrayItems(placesOutHex(m))[1]!)));
    }
  });

  test("each run calculates from the transported Basis and verifies offline with no callback, at its own question only", () => {
    for (const mask of MASKS) {
      const { items: x } = report({ mask });
      assert.equal(stage(x.basis, GRAPH), "pass");
      assert.equal(verifyAddresses(claimOfItems(x), { mask }).r.ok, true, `mask ${mask}`);
    }
    assert.equal(verifyAddresses(claimOfItems(report().items), { mask: 254 }).r.ok, false, "another question");
  });

  test("masks 4 and 8 have identical Answer and position bytes; only the first names (a,0)", () => {
    const [x4, x8] = [4, 8].map((mask) => report({ mask }).items);
    assert.equal(x4!.answer, x8!.answer);
    assert.deepEqual(addressesModel(4).positions, addressesModel(8).positions);
    assert.notEqual(x4!.candidates, x8!.candidates);
    assert.deepEqual(addressesModel(4).parts.map((p) => [p.owner, p.position]), [[A_REF, 0n]]);
    assert.deepEqual(addressesModel(8).parts.map((p) => [p.owner, p.position]), [[A_REF, 1n]]);
    for (const [mask, position] of [[4, 0], [8, 1]] as const) {
      const run = report({ mask }).run;
      assert.equal(payloadOf(enc(runPath(run).parts.resultRow(0))), ar(bs(A_REF), ar(int(position), "01")));
      assert.equal(enc(runPath(run).parts.result), placesOutHex(addressesModel(mask)));
    }
  });

  test("masks 0, 1, 16 and 17 have empty results at Candidates; their Bases distinguish the inputs", () => {
    const xs = [0, 1, 16, 17].map((mask) => report({ mask }).items);
    for (const x of xs) assert.equal(x.candidates, xs[0]!.candidates);
    assert.equal(new Set(xs.map((x) => x.basis)).size, 4);
    for (const [n, mask] of [0, 1, 16, 17].entries()) {
      assert.deepEqual(arrayItems(arrayItems(xs[n]!.basis)[6]!), [ar("00", askedHex(askedAt(mask)))]);
    }
    assert.deepEqual(addressesModel(17).formed.map((x) => x.producers), [[0, 1]], "−1 and 3/2 share the None row");
  });
});

describe("§38: positions from the real links, on execution and after transport", () => {
  test("all 256 runs: every owner followed through places, the expansion and the full Option to each input, and None to its empty range", () => {
    const run: number[][] = [];
    const calc: number[][] = [];
    for (const mask of MASKS) {
      const m = addressesModel(mask);
      const r = report({ mask });
      const a = positionsOf(runPath(r.run), m);
      const b = positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m);
      assert.deepEqual(a, m.positions, `run ${mask}`);
      assert.deepEqual(b, a, `calculation ${mask}`);
      run.push(a);
      calc.push(b);
    }
    for (const column_ of [run, calc]) {
      const [octets, distinct, digest] = column(column_.map((p) => Buffer.from(p).toString("hex")));
      assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
    }
  });
  test("masks 4 and 8 on both paths: the same positions, different asked rows behind them", () => {
    for (const mask of [4, 8]) {
      const m = addressesModel(mask);
      for (const p of [runPath(report({ mask }).run), calculationPath(calculated(report({ mask }).items.basis, GRAPH))]) {
        assert.equal(Buffer.from(positionsOf(p, m)).toString("hex"), "00010100000000");
        assert.equal(payloadOf(enc(p.formed.inputRow(0))), askedRowHex(PROPOSALS[mask === 4 ? 2 : 3]!));
      }
    }
  });
});

describe("§38: edited Bases and selections", () => {
  const x = () => report().items;
  test("mask 254's Basis under mask 255's invocation and evaluation: the same Candidates, one None contributor; verification fails", () => {
    const b254 = report({ mask: 254 }).items.basis;
    const calc = calculated(b254, GRAPH);
    const p = calculationPath(calc);
    const formed = p.formed.links();
    assert.ok(formed.kind === "project");
    assert.deepEqual(formed.contributors[0], [3], "only 3/2 forms None now");
    assert.equal(enc(p.parts.result), enc(runPath(report().run).parts.result), "the same Candidates rows");
    assert.equal(report({ mask: 254 }).items.candidates, x().candidates);
    const claim = claimOf(x().evaluation, b254, x().invocation);
    assert.equal(claim.replay, handReplay(x().evaluation, b254));
    assert.equal(verifyAddresses(claim).r.ok, false);
  });

  /** Replace the candidate rows alone (Basis item 11), preserving row order. */
  const editCandidates = (f: (rows: string[]) => string[]) => {
    const top = arrayItems(x().basis);
    const [type, record] = arrayItems(top[11]!);
    const [rows] = arrayItems(record!);
    top[11] = ar(type!, ar(ar(...f(arrayItems(rows!)))));
    return ar(...top);
  };
  const A4 = ar(bs(A_REF), ar(int(4), "01"));
  const AU = ar(bs(A_REF), ar(int(U), "01"));
  test("remove (a,4) from places alone, or change U to 2⁶⁴ there alone: calculation and verification fail with fresh digests", () => {
    const rows = arrayItems(arrayItems(arrayItems(arrayItems(x().basis)[11]!)[1]!)[0]!);
    assert.deepEqual(rows.slice(4), [A4, AU]);
    const edits = [
      editCandidates((r) => r.filter((e) => e !== A4)),
      editCandidates((r) => r.map((e) => (e === AU ? ar(bs(A_REF), ar(int(1n << 64n), "01")) : e))),
    ];
    for (const edited of edits) {
      assert.notEqual(edited, x().basis);
      assert.equal(stage(edited, GRAPH), "fail");
      assert.equal(verifyAddresses(claimOf(x().evaluation, edited, x().invocation)).r.ok, false);
    }
  });

  test("removing the sole argument at mask 0 fails the input check", () => {
    const top = arrayItems(report({ mask: 0 }).items.basis);
    assert.deepEqual(arrayItems(top[6]!), [ar("00", askedHex([]))]);
    top[6] = ar();
    assert.equal(stage(ar(...top), GRAPH), "inputs");
  });

  test("selecting places alone and designating refs gives invalid-binding at the root", () => {
    const p = addressesRun({ answers: ["places"], candidates: ["refs"] });
    assert.equal(refusal(p.r.outcome), "invalid-binding []");
  });
});

describe("§38: valid constants and the reversed pair", () => {
  const withNumber = (n: number, d = 1) => ADDRESSES.replace(
    ar(tx("field"), ar(tx("row")), tx("position")),
    ar(tx("literal"), ar("01", ar(int(n), int(d)))),
  );
  test("a constant −1 or 1/2: all eight proposals contribute to a single None; refs and places are empty", () => {
    for (const [n, d] of [[-1, 1], [1, 2]] as const) {
      const program = withNumber(n, d);
      assert.notEqual(program, ADDRESSES);
      const r = report({ program });
      const formed = runPath(r.run).formed.links();
      assert.ok(formed.kind === "project");
      assert.deepEqual(formed.contributors, [[0, 1, 2, 3, 4, 5, 6, 7]]);
      assert.deepEqual(runResults(r.run).map((v) => enc(v.value)), [ar(arrayItems(refsOutHex(addressesModel(0)))[0]!, ar())]);
      assert.equal(enc(runPath(r.run).parts.result), ar(PLACES_T, ar()));
      assert.equal(verifyAddresses(claimOfItems(r.items), { program }).r.ok, true);
    }
  });
  test("a constant zero: two owners at position zero, one producer for (f,0) and seven for (a,0)", () => {
    const program = withNumber(0);
    const r = report({ program });
    const p = runPath(r.run);
    const formed = p.formed.links();
    assert.ok(formed.kind === "project");
    assert.deepEqual(formed.contributors, [[1], [0, 2, 3, 4, 5, 6, 7]]);
    assert.equal(enc(p.parts.result), ar(PLACES_T, ar(ar(bs(F_REF), ar("00", "01")), ar(bs(A_REF), ar("00", "01")))));
    assert.equal(enc(runResults(r.run)[0]!.value), ar(arrayItems(refsOutHex(addressesModel(0)))[0]!, ar(ar(bs(F_REF)), ar(bs(A_REF)))));
  });
  test("only (0,a) and (1,f): input 1 gives formed position 0 because Occurrence compares the Ref first; places keeps that order", () => {
    const asked: Proposal[] = [[rat(0), A_REF], [rat(1), F_REF]];
    const m = addressesModel(0, asked);
    assert.deepEqual(m.formed.map((f) => [f.address, f.producers]), [[[F_REF, 1n], [1]], [[A_REF, 0n], [0]]]);
    const r = report({ asked });
    const p = runPath(r.run);
    const formed = p.formed.links();
    assert.ok(formed.kind === "project");
    assert.deepEqual(formed.contributors, [[1], [0]]);
    assert.equal(enc(p.parts.result), ar(PLACES_T, ar(ar(bs(F_REF), ar("01", "01")), ar(bs(A_REF), ar("00", "01")))));
    const b = positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m);
    assert.deepEqual(b, m.positions);
    assert.deepEqual(positionsOf(p, m), m.positions);
  });
});
