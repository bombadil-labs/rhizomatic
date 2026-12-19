// Slice 3.53 (docs/alg2/3-53-panel-items.md), evidence 1: Panel of vectors/alg2/replay.md §30.
// Every pair, panel, grouping key, board row, List position, collected element and local item link
// below comes from the hand model of ./panel-fixture.ts, written from §30 and §24's table before any
// witness call (its header records the derivation). The six item digests, the level table, the
// seven concatenations and the two edits' digests are the published figures. Each run is inspected
// on execution and again on the calculation of its own Basis after the items travel as bytes, at
// every root of every instruction in both link directions, and each report verifies offline with no
// store at all, at its own level and pin only.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { runCandidate, runResults, type ProgramGraph } from "../src/program.ts";
import {
  inspectGrouping, inspectItems, inspectKey, inspectOrder, inspectPredicate, inspectReducer, inspectValues, type ItemInspection,
} from "../src/value.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { split } from "./result-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { bs, claimOfItems, enc, itemsOf, KEY_T, keyP, KEYS, sized, type Items6 } from "./prefer-fixture.ts";
import {
  ar, argsOf, BOARD_T, EDITS, model, num, panel, PANEL, PANEL_BYTES, PANEL_FILE, PANEL_OCTETS, PANEL_PIN, panelRun, sha, tx, VARIANTS,
  verifyPanel, calcSites, execSites, type Edit, type Model, type Sites, type Variant,
} from "./panel-fixture.ts";

const CONCATENATIONS = {
  answer: [10, 5768, "a9f01d4ff8a41a1bccd2787d6f8b38adf36a3f28baac6f0ed90390af2352f5b7"],
  candidates: [32, 14376, "92ad2f003257b98c26ea3c98b69cdb7d54993d5e3b2c08814ac39a239dc75ee6"],
  invocation: [32, 10752, "5d48e4fd34b90103690d816005986fd3aa21e83d52ab845624db2b133d023e13"],
  evaluation: [32, 2432, "f4dc59aca6318fd3519fe76a4d203783e501da8809811b89d85e31e7c167d62e"],
  basis: [32, 23368, "ad109a885269fa3b1656c5b56372f63a65d0a191e64cbb8ea9b3e59521c2ead8"],
  replay: [32, 3136, "2dbb649c1d49c76172fc6c102cfbd794061292ea1ae57a9055abb3add1829050"],
  positions: [20, 332, "c67d075ee0a436883ce0236fd833350275e464ac8e2b5264826359847e1527aa"],
} as const;
const ITEMS = {
  answer: [300, "a21fc17e96bcc3c98de95c354cc5bf4e081cebe4f6b73d5074c806b97bc485a7"],
  candidates: [748, "9f26d20599812dee9a87a731822910cdd83d07c48bdd505eae12f29faa57e532"],
  invocation: [515, "1877a62b1e5d4ad055f75915811d858650724d4ed523ef7f3f55f5728355f2e6"],
  evaluation: [76, "5c9a45eb6597317bb5b628e274eb1d91cc05824edcbdabc4031322ced76e47dc"],
  basis: [1208, "d8fbdc9c361a3443ce41023521d2a826ed35d4d55ac403fe1fad057f273dfca0"],
  replay: [98, "0daa8264b656a541e197f27df9e204109585041f71862f59f24884b8fb419a24"],
} as const;
const LEVELS = {
  answer: ["f5ecb12d394b0542a8964fa9c07329e309b93af8152b5bc00de9fe1814b58184", "491597550cadddd9a5f8ded2d9a085891d2003e32b0b47e659c38652aa2adf16"],
  candidates: ["7bd28e5f4c556dffda0c92d4ee861b0ae6bcf26ed9b8a502dbfc7f8b14382202", "daa9b760a0850ad1a9e556705e0431b4e7bea1a55d38585062b7b23608cb9e4c"],
  basis: ["96e9a5b21455717816002f163deb4100fba5a0059b0a2b2d3a8d10674cdcd246", "73a32cb08ed5f2e7cbf7137c85aa4e3c1a11e471c93f188f6c0ec5c411905f1a"],
  replay: ["1877a62b1e5d4ad055f75915811d858650724d4ed523ef7f3f55f5728355f2e6", "0daa8264b656a541e197f27df9e204109585041f71862f59f24884b8fb419a24"],
} as const;
type Level = keyof typeof LEVELS;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const byte = (x: number) => x.toString(16).padStart(2, "0");
/** Reducer ordinals of board in declaration order. */
const UNIQUE = 0;
const LINE = 1;
const COUNT = 2;

/** §30's run order: variants 0 to 3, within each masks 0 to 7. */
const RUNS: { variant: Variant; mask: number }[] = [];
for (const variant of [0, 1, 2, 3] as Variant[]) for (let mask = 0; mask < 8; mask += 1) RUNS.push({ variant, mask });
const graphs = new Map<string, ProgramGraph>();
const graphFor = (program: string) => {
  let g = graphs.get(program);
  if (g === undefined) graphs.set(program, (g = graphOf(program, [])));
  return g;
};

/** One reached constructor site at the root, checked whole, both link directions included. */
function checkSite(ins: ItemInspection, path: number[], kind: "list" | "set", elementOf: readonly number[], collection: string, what: string) {
  assert.equal(ins.count, 1, what);
  const elements = kind === "list" ? elementOf.length : new Set(elementOf).size;
  assert.deepEqual(ins.site(0), { path, kind, items: elementOf.length, reached: true, elements }, what);
  assert.equal(enc(ins.collection(0)!), collection, what);
  assert.deepEqual(ins.elements(0), elementOf, what);
  elementOf.forEach((e, j) => assert.equal(ins.element(0, j), e, `${what} item ${j}`));
  for (let e = 0; e < elements; e += 1) {
    assert.deepEqual(ins.items(0, e), elementOf.flatMap((x, j) => (x === e ? [j] : [])), `${what} element ${e}`);
  }
}
/** {t}: every offer sits at t (§24), the only key of both join roles. */
const T_SET = standalone(ar("0d", KEY_T), ar(keyP("t")));
const keySetHex = (keys: readonly ("K" | "L")[]) => standalone(ar("0d", "07"), ar(...keys.map((k) => bs(KEYS[k]))));
const textsHex = (tag: "0c" | "0d", xs: readonly string[]) => standalone(ar(tag, "02"), ar(...xs.map(tx)));

/**
 * The positions stream of one run read from the witness's links alone, with every root of every
 * instruction checked against the model in both directions: both join keys on every offer, the
 * predicate on every cross row (each false one included), each written panels expression (each copy
 * behind a coalesced row included), the grouping key of every pair, each reducer value and order
 * term on every pair (null on an unrequested pair; TypeError for count), and every inner item of
 * line and unique back through the pairs and the join to the offers.
 */
function positionsOf(s: Sites, m: Model, what: string): string {
  const cross = s.op(0);
  const pairs = s.op(1);
  const panels = s.vals(2);
  const board = s.sum(3);
  const n = m.offers.length;
  // cross: both keys on every offer; on a self join both roles read the same relation.
  assert.deepEqual([cross.inputSize, cross.rightSize, cross.resultSize], [n, n, m.crossSize], what);
  for (let i = 0; i < n; i += 1) {
    const l = inspectKey(cross, "left", i);
    assert.deepEqual([l.operation, l.root, l.position], ["join", "left", i], what);
    checkSite(l, [], "set", [0, 0], T_SET, `${what} left key ${i}`);
    const r = inspectKey(cross, "right", i);
    assert.deepEqual([r.operation, r.root, r.position], ["join", "right", i], what);
    checkSite(r, [], "set", [0], T_SET, `${what} right key ${i}`);
  }
  // pairs: the predicate on every cross row, rejected rows included.
  const wl = pairs.links();
  assert.ok(wl.kind === "where");
  assert.deepEqual(wl.kept, m.pairs.map((p) => p.cross), what);
  for (let c = 0; c < m.crossSize; c += 1) {
    const ins = inspectPredicate(pairs, c);
    assert.deepEqual([ins.operation, ins.root, ins.position], ["where", "predicate", c], what);
    const kept = m.pairs.some((p) => p.cross === c);
    assert.equal(wl.decisions[c], kept, what);
    checkSite(ins, [2], "set", [0], standalone(ar("0d", "00"), ar(kept ? "f5" : "f4")), `${what} predicate ${c}`);
  }
  // panels: each written expression, every copy of a coalesced row.
  assert.equal(panels.expressions, m.exprs.length, what);
  let out = byte(m.exprs.length);
  const vl = panels.links();
  m.exprs.forEach((e, x) => {
    const ins = inspectValues(panels, x);
    assert.deepEqual([ins.operation, ins.root, ins.position, ins.reducer, ins.term], ["values", "values", x, null, null], what);
    checkSite(ins, [1, 0, 1], "set", e.elements, keySetHex(e.set), `${what} panels ${x}`);
    const row = vl.contributors.findIndex((g: number[]) => g.includes(x));
    assert.equal(row, e.row, `${what} panels ${x}`);
    out += byte(row);
  });
  assert.deepEqual(vl.contributors, m.panels.map((_, r) => m.exprs.flatMap((e, x) => (e.row === r ? [x] : []))), what);
  // board: the grouping key on every pair; each reducer root on every pair.
  assert.deepEqual([board.domainSize, board.inputSize, board.resultSize], [m.panels.length, m.pairs.length, m.board.length], what);
  out += byte(m.pairs.length);
  m.pairs.forEach((p, k) => {
    const g = inspectGrouping(board, k);
    assert.deepEqual([g.operation, g.root, g.position], ["summarize", "grouping", k], what);
    checkSite(g, [], "set", [p.u, p.v], keySetHex(p.key), `${what} grouping ${k}`);
    // The panels row through the result rows' requests and groups.
    let row: number | null = null;
    for (let j = 0; j < board.resultSize; j += 1) if (board.group(j).includes(k)) row = board.request(j);
    assert.equal(row, p.panel, `${what} pair ${k}`);
    out += byte(row ?? 255) + g.elements(0).map(byte).join("");
    for (const reducer of [UNIQUE, LINE]) {
      const v = inspectReducer(board, k, reducer);
      if (p.panel === null) {
        assert.equal(v, null, `${what} unrequested ${k}`);
        continue;
      }
      assert.deepEqual([v!.root, v!.position, v!.reducer, v!.term], ["value", k, reducer, null], what);
      checkSite(v!, [], "set", p.ab, textsHex("0d", p.verdicts), `${what} value ${reducer} of ${k}`);
    }
    const o = inspectOrder(board, k, LINE, 0);
    if (p.panel === null) assert.equal(o, null, `${what} unrequested order ${k}`);
    else {
      assert.deepEqual([o!.root, o!.position, o!.reducer, o!.term], ["order", k, LINE, 0], what);
      checkSite(o!, [], "list", [0, 1], textsHex("0c", [p.a, p.b]), `${what} order of ${k}`);
    }
    assert.throws(() => inspectReducer(board, k, COUNT), TypeError, what);
    assert.throws(() => inspectOrder(board, k, COUNT, 0), TypeError, what);
    assert.throws(() => inspectOrder(board, k, UNIQUE, 0), TypeError, what);
  });
  // The result rows and every inner item of line and unique, back to the offers.
  out += byte(board.resultSize);
  m.board.forEach((r, j) => {
    assert.equal(board.request(j), r.panel, `${what} row ${j}`);
    assert.deepEqual(board.group(j), r.group, `${what} row ${j}`);
    const line = r.line.map((_, i) => board.listProducer(j, LINE, i));
    assert.deepEqual(line, r.line, `${what} row ${j} line`);
    out += byte(r.panel) + byte(line.length) + line.map(byte).join("");
    // Each List position: its own producer's D, and each element of D to its A or B item, then to
    // the left or right offer of that pair.
    line.forEach((k, i) => {
      const ins = inspectReducer(board, k, LINE)!;
      const p = m.pairs[k]!;
      const [left, right] = cross.pairSources(wl.kept[k]!);
      assert.deepEqual([left, right], [p.left, p.right], `${what} line ${i}`);
      for (let e = 0; e < p.verdicts.length; e += 1) {
        const offers = ins.items(0, e).map((item) => (item === 0 ? left : right));
        assert.deepEqual(offers.map((x) => m.offers[x]!.value), offers.map(() => p.verdicts[e]), `${what} line ${i} element ${e}`);
      }
    });
    // unique: each distinct D, every producer, and each of its elements to the items of each producer.
    r.unique.forEach((u, e) => {
      const producers = board.producers(j, UNIQUE, e);
      assert.deepEqual(producers, r.producers[e]!, `${what} unique ${e}`);
      for (const k of producers) {
        const ins = inspectReducer(board, k, UNIQUE)!;
        assert.equal(enc(ins.collection(0)!), textsHex("0d", u), `${what} unique ${e} from ${k}`);
        // Each inner element of that producer's own D to its items, then to the offers behind them.
        const [left, right] = cross.pairSources(wl.kept[k]!);
        u.forEach((verdict, inner) => {
          const offers = ins.items(0, inner).map((item) => (item === 0 ? left : right));
          assert.ok(offers.length > 0, `${what} unique ${e} from ${k}`);
          for (const x of offers) assert.equal(m.offers[x]!.value, verdict, `${what} unique ${e} from ${k} element ${inner}`);
          assert.deepEqual(ins.items(0, inner), [0, 1].filter((item) => m.pairs[k]!.ab[item] === inner), `${what} unique ${e} from ${k}`);
        });
      }
    });
  });
  return out;
}

describe("§30: Panel, rebuilt", () => {
  test("the notation encodes to exactly panel.cbor, 1,329 octets and the published pin; each variant's and edit's octets and pin", () => {
    assert.deepEqual([PANEL_BYTES.length, sha(PANEL_FILE)], [PANEL_OCTETS, PANEL_PIN]);
    assert.equal(PANEL, PANEL_FILE);
    for (const v of [0, 1, 2, 3] as Variant[]) {
      const p = panel({ variant: v });
      assert.deepEqual([p.length / 2, sha(p)], [VARIANTS[v].octets, VARIANTS[v].pin], `variant ${v}`);
    }
    for (const e of ["down", "remove"] as Edit[]) {
      const p = panel({ edit: e });
      assert.deepEqual([p.length / 2, sha(p)], [EDITS[e].octets, EDITS[e].pin], e);
    }
  });
  test("the hand model reproduces §30 at mask 7: panels, pairs, board, line and unique, and the variant 0 positions stream", () => {
    const m = model(7);
    assert.deepEqual(m.exprs.map((e) => [e.row, e.elements]), [[1, [1, 0]], [0, [0, 0]], [1, [0, 1]], [2, [0]]]);
    assert.deepEqual(m.panels, [["K"], ["K", "L"], ["L"]]);
    assert.deepEqual(m.pairs.map((p) => [p.cross, p.left, p.right, p.panel, p.u, p.v, p.verdicts, p.ab]), [
      [1, 0, 1, 1, 0, 1, ["block", "ship"], [1, 0]],
      [2, 0, 2, 0, 0, 0, ["ship"], [0, 0]],
      [5, 1, 2, 1, 1, 0, ["block", "ship"], [0, 1]],
    ]);
    assert.deepEqual(m.board.map((r) => [r.panel, r.group, r.line, r.unique, r.producers]), [
      [2, [], [], [], []],
      [0, [1], [1], [["ship"]], [[1]]],
      [1, [0, 2], [2, 0], [["block", "ship"]], [[0, 2]]],
    ]);
    assert.equal(m.positions, "0401000102" + "03010001000000010100" + "03020000010101020200");
    // Variants 1, 2 and 3 at mask 7.
    assert.equal(model(7, { variant: 1 }).board.flatMap((r) => r.group).join(","), "1");
    assert.equal(model(7, { variant: 2 }).board.flatMap((r) => r.group).join(","), "0,2");
    assert.equal(model(7, { variant: 3 }).board.length, 0);
    // Answer at masks 3 and 6 is the same; the mixed pair is m,n and then n,p.
    assert.equal(model(3).answer, model(6).answer);
    const mixed = (mask: number) => { const x = model(mask); return x.pairs.map((p) => x.offers[p.left]!.mapping + x.offers[p.right]!.mapping); };
    assert.deepEqual([mixed(3), mixed(6)], [["mn"], ["np"]]);
  });
});

function checkReport(o: { variant: Variant; mask: number }, n: number | string): Items6 & { positions: string } {
  const m = model(o.mask, { variant: o.variant });
  const program = panel({ variant: o.variant });
  const p = panelRun({ mask: o.mask, program });
  const x = itemsOf(p);
  assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], `run ${n}`);
  assert.ok(p.r.outcome.ok);
  const run = p.r.outcome.run;
  assert.deepEqual(runResults(run).map((r) => enc(r.value)), [m.boardHex], `run ${n}`);
  assert.equal(enc(runCandidate(run, 0).value), m.offersHex, `run ${n}`);
  const onRun = positionsOf(execSites(run), m, `run ${n}`);
  // The calculation of the Basis alone, after the bytes travel.
  const calc = calculated(x.basis, graphFor(program));
  const onBasis = positionsOf(calcSites(calc), m, `Basis ${n}`);
  assert.deepEqual([onRun, onBasis], [m.positions, m.positions], `run ${n}`);
  assert.equal(verifyPanel(claimOfItems(x), { mask: o.mask, program }).r.ok, true, `run ${n} verifies`);
  return { ...x, positions: m.positions };
}

describe("§30: all 32 reports", () => {
  test("each run: the model's rows and every root's item links in both directions on execution and on its calculated Basis; seven concatenations; each verifies offline", () => {
    const items = RUNS.map(checkReport);
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
  });

  test("mask 7, variant 0: the six published items; the other variants give other higher items", () => {
    const x = itemsOf(panelRun());
    for (const k of Object.keys(ITEMS) as (keyof typeof ITEMS)[]) assert.deepEqual(sized(x[k]), ITEMS[k], k);
    for (const v of [1, 2, 3] as Variant[]) {
      const y = itemsOf(panelRun({ program: panel({ variant: v }) }));
      for (const k of ["invocation", "evaluation", "basis", "replay"] as const) assert.notEqual(y[k], x[k], `variant ${v} ${k}`);
    }
  });

  test("mask 7: neither mixed pair supplies a reducer value or order term in variant 1; only they do in variant 2; variant 3 has no board row; offers stay eligible", () => {
    for (const v of [1, 2, 3] as Variant[]) {
      const p = panelRun({ program: panel({ variant: v }) });
      assert.ok(p.r.outcome.ok);
      const s = execSites(p.r.outcome.run);
      const board = s.sum(3);
      const supplied = [0, 1, 2].filter((k) => inspectReducer(board, k, LINE) !== null);
      const expected: Record<number, number[]> = { 1: [1], 2: [0, 2], 3: [] };
      assert.deepEqual(supplied, expected[v], `variant ${v}`);
      for (const k of [0, 1, 2]) assert.equal(inspectOrder(board, k, LINE, 0) !== null, supplied.includes(k), `variant ${v} pair ${k}`);
      // Grouping runs on every pair even in variant 3.
      for (const k of [0, 1, 2]) assert.equal(inspectGrouping(board, k).collection(0) !== null, true);
      assert.equal(board.resultSize, v === 3 ? 0 : v === 1 ? 2 : 1, `variant ${v}`);
      assert.equal(enc(runCandidate(p.r.outcome.run, 0).value), model(7).offersHex);
    }
  });

  test("masks 3 and 6, variant 0: equal Answers; the mixed pair traces to m,n and then to n,p, on execution and after transport", () => {
    const xs = [3, 6].map((mask) => itemsOf(panelRun({ mask })));
    assert.equal(xs[0]!.answer, xs[1]!.answer);
    assert.notEqual(xs[0]!.candidates, xs[1]!.candidates);
    const traced: string[][] = [];
    for (const [i, mask] of [3, 6].entries()) {
      const p = panelRun({ mask });
      assert.ok(p.r.outcome.ok);
      const m = model(mask);
      for (const s of [execSites(p.r.outcome.run), calcSites(calculated(xs[i]!.basis, graphFor(PANEL)))]) {
        const board = s.sum(3);
        // The mixed row is the last ({L} 0, {K} 0, {K,L} 1); its single list position.
        const j = board.resultSize - 1;
        assert.deepEqual(inspectValues(s.vals(2), 0).collection(0) !== null, true);
        const k = board.listProducer(j, LINE, 0);
        const kept = s.op(1).links();
        assert.ok(kept.kind === "where");
        const [l, r] = s.op(0).pairSources(kept.kept[k]!);
        // Each grouping item: U from the left offer, V from the right.
        const g = inspectGrouping(board, k);
        const writers = [m.offers[l]!.writer, m.offers[r]!.writer];
        assert.deepEqual(g.elements(0), writers.map((w) => (w === "K" ? 0 : 1)));
        traced.push([m.offers[l]!.mapping, m.offers[r]!.mapping]);
      }
    }
    assert.deepEqual(traced, [["m", "n"], ["m", "n"], ["n", "p"], ["n", "p"]]);
  });
});

describe("§30: the levels and the actual runs", () => {
  const invocationAt = (invocation: string, level: Level) => {
    const it = arrayItems(invocation);
    assert.equal(it[8], tx("replay"));
    it[8] = tx(level);
    return ar(...it);
  };
  test("only the level changes: each level's digests on the same Basis; each verifies at its own level and pin only", () => {
    const x = itemsOf(panelRun());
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
      for (const chosen of claims.keys()) assert.equal(verifyPanel(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      assert.equal(verifyPanel(claim, { level, program: panel({ edit: "down" }) }).r.ok, false, `${level} under another pin`);
    }
  });
  test("the actual Answer and Candidates runs give the model's independent bytes at every mask", () => {
    for (let mask = 0; mask < 8; mask += 1) {
      const m = model(mask);
      for (const level of ["answer", "candidates"] as const) {
        const r = runCalls(selectionOf(PANEL, []), argsOf(mask), ["board"], ["eligible"], level, false, null, [], [], [], () => true);
        assert.ok(r.outcome.ok);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), level === "answer" ? m.answer : m.candidates, `${mask} ${level}`);
      }
    }
  });
});

describe("§30: change the explanation alone", () => {
  test("down and remove keep Answer and Candidates on all masks with their own pins; at mask 7 their Basis and Replay digests and changed links", () => {
    for (const edit of ["down", "remove"] as Edit[]) {
      const program = panel({ edit });
      for (let mask = 0; mask < 8; mask += 1) {
        const m0 = model(mask);
        const m = model(mask, { edit });
        assert.deepEqual([m.answer, m.candidates], [m0.answer, m0.candidates], `${edit} model ${mask}`);
        const p = panelRun({ mask, program });
        const x = itemsOf(p);
        assert.deepEqual([x.answer, x.candidates], [m0.answer, m0.candidates], `${edit} ${mask}`);
        assert.ok(p.r.outcome.ok);
        const onRun = positionsOf(execSites(p.r.outcome.run), m, `${edit} ${mask}`);
        const onBasis = positionsOf(calcSites(calculated(x.basis, graphFor(program))), m, `${edit} Basis ${mask}`);
        assert.deepEqual([onRun, onBasis], [m.positions, m.positions]);
        if (mask === 7) {
          assert.deepEqual([sha(x.basis), sha(x.replay)], [EDITS[edit].basis, EDITS[edit].replay], edit);
          assert.equal(verifyPanel(claimOfItems(x), { program }).r.ok, true, edit);
          assert.equal(verifyPanel(claimOfItems(x)).r.ok, false, `${edit} under Panel's pin`);
          const s = execSites(p.r.outcome.run);
          if (edit === "down") assert.deepEqual([0, 1].map((i) => s.sum(3).listProducer(2, LINE, i)), [0, 2]);
          else {
            // Only expression 1 ([K,L] now at position 1) contributes to the mixed request.
            assert.deepEqual(s.vals(2).contributors(1), [1]);
            assert.deepEqual(inspectValues(s.vals(2), 1).elements(0), [0, 1]);
          }
        }
      }
    }
  });
});

describe("§30: edited reports fail", () => {
  /** The answers pair of a Basis with board replaced by a standalone of the same type. */
  const withBoard = (basis: string, board: string) => {
    const items = arrayItems(basis);
    const [type] = arrayItems(items[10]!);
    items[10] = ar(type!, ar(split(board)[1]));
    return ar(...items);
  };
  const K_ = bs(KEYS.K);
  const L_ = bs(KEYS.L);
  const D = ar(tx("block"), tx("ship"));
  const H = ar(tx("ship"));
  const boardOf = (mixedLine: readonly string[]) =>
    standalone(BOARD_T, ar(ar(num(0), ar(L_), ar(), ar()), ar(num(1), ar(K_), ar(H), ar(H)), ar(num(2), ar(K_, L_), ar(...mixedLine), ar(D))));
  test("mask 7: one inner Set of line changed, or a repeated List position removed, each canonical, fails calculation and verification under a fresh address", () => {
    const x = itemsOf(panelRun());
    const m = model(7);
    assert.equal(boardOf([D, D]), m.boardHex);
    assert.equal(withBoard(x.basis, m.boardHex), x.basis);
    for (const [what, edited] of [
      ["the second D as {ship}", withBoard(x.basis, boardOf([D, H]))],
      ["the first D as {block}", withBoard(x.basis, boardOf([ar(tx("block")), D]))],
      ["[D] for [D,D]", withBoard(x.basis, boardOf([D]))],
    ] as const) {
      assert.notEqual(sha(edited), sha(x.basis), what);
      assert.equal(stage(edited, graphFor(PANEL)), "fail", what);
      const claim = claimOf(x.evaluation, edited, x.invocation);
      assert.notEqual(sha(claim.replay), sha(x.replay), what);
      assert.equal(verifyPanel(claim).r.ok, false, what);
    }
  });
});

// The old 3.52 entry point keeps its refusal of every other kind, on every Panel instruction.
describe("§30: the 3.52 entry point is unchanged", () => {
  test("inspectItems refuses the join, the where and the values and summarize runs with TypeError", () => {
    const p = panelRun();
    assert.ok(p.r.outcome.ok);
    const s = execSites(p.r.outcome.run);
    assert.throws(() => inspectItems(s.op(0), 0), TypeError);
    assert.throws(() => inspectItems(s.op(1), 0), TypeError);
    assert.throws(() => inspectItems(s.vals(2) as never, 0), TypeError);
    assert.throws(() => inspectItems(s.sum(3) as never, 0), TypeError);
  });
});
