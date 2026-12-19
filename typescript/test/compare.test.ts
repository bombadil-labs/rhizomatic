// Slice 3.52 (docs/alg2/3-52-collection-items.md), evidence 1: Compare of vectors/alg2/replay.md §28.
// Every pair, List, Set, result position and element link below comes from the hand model of
// ./compare-fixture.ts, written from §28 and §24's table before any witness call; the six item
// digests, the level table and the seven concatenations are the published figures. Each run is
// inspected on execution and again on the calculation of its own Basis after the items travel as
// bytes, in both link directions for every item of every pair, and each report verifies offline with
// no store at all.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runCandidate, runInstruction, runResults, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { inspectItems, type OperationRun } from "../src/value.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { split } from "./result-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { ar, bs, claimOfItems, enc, itemsOf, keyP, sized, tx, type Items6 } from "./prefer-fixture.ts";
import {
  argsOf, compare, COMPARE, COMPARE_BYTES, COMPARE_FILE, COMPARE_OCTETS, COMPARE_PIN, compareRun, DISTINCT_T, model, ORDERED_T, sha,
  VARIANTS, verifyCompare, type Model, type Variant,
} from "./compare-fixture.ts";

const CONCATENATIONS = {
  answer: [5, 6024, "c9285f1f0bf287374aa4db67161f6226833d38d206815666fe5a25655ea1c0e6"],
  candidates: [10, 14632, "387300787a8dca81922cde5935e36dc46dd742b2fad67bf53dd830b7e22d8f09"],
  invocation: [32, 10784, "b0d150f9e60665725485d1e115bf1a756ac21f46eeb2721d8caffe39fec38044"],
  evaluation: [32, 2432, "9868cfdf25a3377e32e2a8d329c5301ee419e80571cf8722fbc5a290823a859f"],
  basis: [32, 23624, "2d22bfe56d1077fb6f5cd6a4d94860f65851ba28b3fc2becb841827a58c04ccf"],
  replay: [32, 3136, "214e6c2a1fd12a45fe91b0889b9b6a6968669272e9737ed14fe0092a0f53a270"],
  positions: [11, 246, "9888c7638ddd2004381d0fc0db87c8f1362319f79746512370340e25c732c528"],
} as const;
const ITEMS = {
  answer: [270, "567c2faa36752465ecf8b14fb6347dd450d3594f4a1c7ec0f0e181afc17d9045"],
  candidates: [718, "fb28ba704db0babdc2ac6e586e99cadf5a6dbd32acfa98e8c67e8922bd7c0f69"],
  invocation: [516, "c2c7b91274cfb91a8cdec3f1cb7322fba64b55e62b7cef08eac2915840547c9f"],
  evaluation: [76, "288baedf4e78c3200c3703b4fa7ce3453fc47d784d98243725607c86c68c15e0"],
  basis: [1178, "4c79bd5b69948fbf9ce1baf10405e033433b06f6ffff93fed80464b9666b0684"],
  replay: [98, "ce7f20c66ac22ca037059778c686f5fb3f1c1094e3c8cdd16c3d564e287a3089"],
} as const;
const LEVELS = {
  answer: ["17d82760cfcf304fd42befb4f5b260744761a9becf460777fd56639f3350fa13", "367b9e63c90ad707ce1dfbbefe453397824278d780bdd9f34cc751aef8140662"],
  candidates: ["283d566b4cfde76abb0759714705fa125fc08646f8e91aec44063dbf635abd6c", "38ad6a878acbbfb6091861330a89c86c507de510358886c7449f272cb418837f"],
  basis: ["ab10983c8e9f0582e3a855881b346b8823d06afca6d626b9d3415f7ac6b89573", "f084c4d59328284a1685f93c62d73c36473f778e3978383f0f610c3afaad4e0d"],
  replay: ["c2c7b91274cfb91a8cdec3f1cb7322fba64b55e62b7cef08eac2915840547c9f", "ce7f20c66ac22ca037059778c686f5fb3f1c1094e3c8cdd16c3d564e287a3089"],
} as const;
type Level = keyof typeof LEVELS;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** §28's run order: variants 0 to 3, within each masks 0 to 7. */
const RUNS: { variant: Variant; mask: number }[] = [];
for (const variant of [0, 1, 2, 3] as Variant[]) for (let mask = 0; mask < 8; mask += 1) RUNS.push({ variant, mask });
const graphs = new Map<Variant, ProgramGraph>();
const GRAPH = (v: Variant = 0) => {
  let g = graphs.get(v);
  if (g === undefined) graphs.set(v, (g = graphOf(compare({ variant: v }), [])));
  return g;
};

/** The four instructions of one landed run, on execution or on a calculation. */
interface Sites { op(k: number): OperationRun }
const execSites = (r: ProgramRun): Sites => ({
  op: (k) => {
    const e = runInstruction(r, k);
    assert.ok(e.executed && e.operation !== null);
    return e.operation;
  },
});
const calcSites = (calc: BasisCalculation): Sites => ({
  op: (k) => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && (c.operation === "join" || c.operation === "where" || c.operation === "project"));
    return c.run;
  },
});

/** The positions record of one run read from the witness's links, every item link checked against the model in both directions. */
function positionsOf(s: Sites, m: Model, v: Variant, what: string): string {
  const join = s.op(0);
  const whereLinks = s.op(1).links();
  assert.ok(whereLinks.kind === "where");
  const ordered = s.op(2);
  const distinct = s.op(3);
  const ol = ordered.links();
  const dl = distinct.links();
  assert.ok(ol.kind === "project" && dl.kind === "project");
  const owner = (groups: number[][], p: number) => groups.findIndex((g) => g.includes(p));
  const byte = (x: number) => x.toString(16).padStart(2, "0");
  let out = byte(whereLinks.kept.length) + byte(ordered.resultSize) + byte(distinct.resultSize);
  assert.equal(whereLinks.kept.length, m.pairs.length, what);
  m.pairs.forEach((pair, p) => {
    const [l, r] = join.pairSources(whereLinks.kept[p]!);
    assert.deepEqual([whereLinks.kept[p], l, r], [pair.cross, pair.left, pair.right], `${what} pair ${p}`);
    // The List: each written item at its own position, both directions.
    const li = inspectItems(ordered, p);
    assert.deepEqual([li.operation, li.position, li.count], ["project", p, 1], what);
    assert.deepEqual(li.site(0), { path: [1, 1, 1], kind: "list", items: VARIANTS[v].list.length, reached: true, elements: pair.list.length }, what);
    assert.equal(enc(li.collection(0)!), standalone(ar("0c", "02"), ar(...pair.list.map(tx))), what);
    assert.deepEqual(li.elements(0), pair.list.map((_, i) => i), what);
    pair.list.forEach((_, i) => {
      assert.equal(li.element(0, i), i, what);
      assert.deepEqual(li.items(0, i), [i], what);
    });
    // The Set: each written item to its element, each element to its ascending items.
    const si = inspectItems(distinct, p);
    assert.deepEqual(si.site(0), { path: [1, 1, 1], kind: "set", items: VARIANTS[v].set.length, reached: true, elements: pair.set.length }, what);
    assert.equal(enc(si.collection(0)!), standalone(ar("0d", "02"), ar(...pair.set.map(tx))), what);
    assert.deepEqual(si.elements(0), pair.elements, `${what} pair ${p} elements`);
    pair.items.forEach((_, j) => assert.equal(si.element(0, j), pair.elements[j], what));
    pair.set.forEach((_, e) => {
      assert.deepEqual(si.items(0, e), pair.elements.flatMap((x, j) => (x === e ? [j] : [])), `${what} pair ${p} element ${e}`);
    });
    const o = owner(ol.contributors, p);
    const d = owner(dl.contributors, p);
    assert.deepEqual([o, d], [pair.ordered, pair.distinct], `${what} pair ${p} rows`);
    out += [l, r, o, d, ...si.elements(0)].map(byte).join("");
  });
  // Every result row's contributors are the model's pairs.
  assert.deepEqual(ol.contributors, m.orderedRows.map((x) => x.pairs), what);
  assert.deepEqual(dl.contributors, m.distinctRows.map((x) => x.pairs), what);
  return out;
}

describe("§28: Compare, rebuilt", () => {
  test("the notation encodes to exactly compare.cbor, 811 octets and the published pin; each variant's octets and pin", () => {
    assert.deepEqual([COMPARE_BYTES.length, sha(COMPARE_FILE)], [COMPARE_OCTETS, COMPARE_PIN]);
    assert.equal(COMPARE, COMPARE_FILE);
    for (const v of [0, 1, 2, 3] as Variant[]) {
      const p = compare({ variant: v });
      assert.deepEqual([p.length / 2, sha(p)], [VARIANTS[v].octets, VARIANTS[v].pin], `variant ${v}`);
    }
  });
  test("the hand model reproduces §28's table at mask 7 and the variant 0 positions record", () => {
    const m = model(7);
    assert.deepEqual(m.pairs.map((p) => [p.left, p.right, p.list, p.ordered, p.set, p.distinct, p.elements]), [
      [0, 1, ["ship", "block"], 1, ["block", "ship"], 0, [1, 0]],
      [0, 2, ["ship", "ship"], 2, ["ship"], 1, [0, 0]],
      [1, 2, ["block", "ship"], 0, ["block", "ship"], 0, [0, 1]],
    ]);
    assert.deepEqual(m.pairs.map((p) => p.cross), [1, 2, 5]);
    assert.equal(m.positions, "030302" + "000101000100" + "000202010000" + "010200000001");
    // All four variants agree at mask 7 on both selected relations.
    for (const v of [1, 2, 3] as Variant[]) {
      const x = model(7, v);
      assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], `variant ${v}`);
    }
    // Reversing the List exchanges the ordered positions of pairs 0 and 2; reversing the Set exchanges each disagreeing pair's links.
    assert.deepEqual(model(7, 1).pairs.map((p) => p.ordered), [0, 2, 1]);
    assert.deepEqual(model(7, 2).pairs.map((p) => p.elements), [[0, 1], [0, 0], [1, 0]]);
    assert.deepEqual(model(7, 3).pairs.map((p) => p.elements), [[1, 0, 1], [0, 0, 0], [0, 1, 0]]);
    // At mask 3 reversing the List changes the Answer; with fewer than two offers both relations are empty.
    assert.notEqual(model(3, 1).answer, model(3, 0).answer);
    for (const mask of [0, 1, 2, 4]) assert.deepEqual([model(mask).pairs.length, model(mask).orderedRows.length], [0, 0]);
  });
});

function checkReport(o: { variant: Variant; mask: number }, n: number | string): Items6 & { positions: string } {
  const m = model(o.mask, o.variant);
  const program = compare({ variant: o.variant });
  const p = compareRun({ mask: o.mask, program });
  const x = itemsOf(p);
  assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], `run ${n}`);
  assert.ok(p.r.outcome.ok);
  const run = p.r.outcome.run;
  assert.deepEqual(runResults(run).map((r) => enc(r.value)), [m.orderedHex, m.distinctHex], `run ${n}`);
  assert.equal(enc(runCandidate(run, 0).value), m.offersHex, `run ${n}`);
  const onRun = positionsOf(execSites(run), m, o.variant, `run ${n}`);
  // The calculation of the Basis alone, after the bytes travel.
  const calc = calculated(x.basis, GRAPH(o.variant));
  const onBasis = positionsOf(calcSites(calc), m, o.variant, `Basis ${n}`);
  assert.deepEqual([onRun, onBasis], [m.positions, m.positions], `run ${n}`);
  assert.equal(verifyCompare(claimOfItems(x), { mask: o.mask, program }).r.ok, true, `run ${n} verifies`);
  return { ...x, positions: m.positions };
}

describe("§28: all 32 reports", () => {
  test("each run: the model's pairs, rows and both directions of every item link on execution and on its calculated Basis; seven concatenations; each verifies offline", () => {
    const items = RUNS.map(checkReport);
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
  });

  test("mask 7, variant 0: the six published items; all four variants give the same Answer and Candidates and different higher items", () => {
    const x = itemsOf(compareRun());
    for (const k of Object.keys(ITEMS) as (keyof typeof ITEMS)[]) assert.deepEqual(sized(x[k]), ITEMS[k], k);
    for (const v of [1, 2, 3] as Variant[]) {
      const y = itemsOf(compareRun({ program: compare({ variant: v }) }));
      assert.deepEqual([y.answer, y.candidates], [x.answer, x.candidates], `variant ${v}`);
      for (const k of ["invocation", "evaluation", "basis", "replay"] as const) assert.notEqual(y[k], x[k], `variant ${v} ${k}`);
    }
    // Even on empty, each edit changes the pin and so all four higher items.
    const e0 = itemsOf(compareRun({ mask: 0 }));
    const e3 = itemsOf(compareRun({ mask: 0, program: compare({ variant: 3 }) }));
    assert.equal(e0.answer, e3.answer);
    for (const k of ["invocation", "evaluation", "basis", "replay"] as const) assert.notEqual(e0[k], e3[k], k);
  });

  test("at mask 7 the ship of distinct row 1 comes from both expressions of pair 1; row 0's ship from pair 0 expression 0 and pair 2 expression 1; both blocks lead to n", () => {
    const p = compareRun();
    assert.ok(p.r.outcome.ok);
    const calc = calculated(itemsOf(p).basis, GRAPH());
    for (const s of [execSites(p.r.outcome.run), calcSites(calc)]) {
      const dl = s.op(3).links();
      assert.ok(dl.kind === "project");
      const keptLinks = s.op(1).links();
      assert.ok(keptLinks.kind === "where");
      const offers = s.op(0);
      // Follow each element of each distinct row to (pair, expression), then through the join to the offer and its mapping.
      const follow = (row: number, element: number) => dl.contributors[row]!.flatMap((pair) => {
        const items = inspectItems(s.op(3), pair).items(0, element);
        const [l, r] = offers.pairSources(keptLinks.kept[pair]!);
        return items.map((j) => {
          const offer = VARIANTS[0].set[j] === "L" ? l : r;
          return [pair, j, ["m", "n", "p"][offer]];
        });
      });
      assert.deepEqual(follow(1, 0), [[1, 0, "m"], [1, 1, "p"]]);
      assert.deepEqual(follow(0, 1), [[0, 0, "m"], [2, 1, "p"]]);
      assert.deepEqual(follow(0, 0), [[0, 1, "n"], [2, 0, "n"]]);
      // Each List position has only its own expression in each contributing row.
      const ol = s.op(2).links();
      assert.ok(ol.kind === "project");
      for (const [row, pairs] of ol.contributors.entries()) {
        for (const pair of pairs) for (let i = 0; i < 2; i += 1) assert.deepEqual(inspectItems(s.op(2), pair).items(0, i), [i], `row ${row}`);
      }
    }
  });
});

describe("§28: the levels and the actual runs", () => {
  const invocationAt = (invocation: string, level: Level) => {
    const it = arrayItems(invocation);
    assert.equal(it[8], tx("replay"));
    it[8] = tx(level);
    return ar(...it);
  };
  test("only the level changes: each level's digests on the same Basis; each verifies at its own level only", () => {
    const x = itemsOf(compareRun());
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
      for (const chosen of claims.keys()) assert.equal(verifyCompare(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });
  test("the actual Answer and Candidates runs give the model's independent bytes at every mask", () => {
    for (let mask = 0; mask < 8; mask += 1) {
      const m = model(mask);
      for (const level of ["answer", "candidates"] as const) {
        const r = runCalls(compareRunSelection(), argsOf(mask), ["ordered", "distinct"], ["eligible"], level, false, null, [], [], [], () => true);
        assert.ok(r.outcome.ok);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), level === "answer" ? m.answer : m.candidates, `${mask} ${level}`);
      }
    }
  });
});
const compareRunSelection = () => selectionOf(COMPARE, []);

describe("§28: edited reports fail", () => {
  /** The answers pair of a Basis with both outputs replaced by standalones of the same types, in record order. */
  const withAnswers = (basis: string, distinct: string, ordered: string) => {
    const items = arrayItems(basis);
    const [type] = arrayItems(items[10]!);
    items[10] = ar(type!, ar(split(distinct)[1], split(ordered)[1]));
    return ar(...items);
  };
  const rowP = (xs: readonly string[]) => ar(keyP("t"), ar(...xs.map(tx)));
  test("mask 7: [ship,ship] as [ship], or a missing distinct row, each canonical, fails calculation and verification under a fresh address", () => {
    const x = itemsOf(compareRun());
    const m = model(7);
    assert.equal(withAnswers(x.basis, m.distinctHex, m.orderedHex), x.basis);
    // [block,ship] < [ship] < [ship,block]: a shorter prefix sorts first.
    const shortened = standalone(ORDERED_T, ar(rowP(["block", "ship"]), rowP(["ship"]), rowP(["ship", "block"])));
    const fewer = standalone(DISTINCT_T, ar(rowP(["block", "ship"])));
    for (const [what, edited] of [
      ["[ship,ship] as [ship]", withAnswers(x.basis, m.distinctHex, shortened)],
      ["without {ship}", withAnswers(x.basis, fewer, m.orderedHex)],
    ] as const) {
      assert.notEqual(sha(edited), sha(x.basis), what);
      assert.equal(stage(edited, GRAPH()), "fail", what);
      const claim = claimOf(x.evaluation, edited, x.invocation);
      assert.notEqual(sha(claim.replay), sha(x.replay), what);
      assert.equal(verifyCompare(claim).r.ok, false, what);
    }
  });
  test("a report from another pin with the same outputs verifies under its own selection only", () => {
    for (const v of [1, 2, 3] as Variant[]) {
      const program = compare({ variant: v });
      const x = itemsOf(compareRun({ program }));
      assert.equal(verifyCompare(claimOfItems(x), { program }).r.ok, true, `variant ${v}`);
      assert.equal(verifyCompare(claimOfItems(x)).r.ok, false, `variant ${v} under variant 0`);
    }
  });
});
