// Slice 3.56 (docs/alg2/3-56-reference-prefixes.md), evidence 1: Series of vectors/alg2/replay.md §36,
// rebuilt byte for byte, its 40 reports and seven concatenations, the example and level table, offline
// verification at each level, the edited Bases and selections, and the positions recovered from the
// real links on execution and on calculation. Every expected figure is derived before the witness
// runs: the program by the hand encoder of ./series-fixture.ts, every row, decision and position by
// its hand model (which reproduces §36's published position digest on its own), the invocation,
// evaluation and Replay by hand, and the remaining items from §36's published digests.
//
// Why can the same locator still appear when the lab drops one version? At masks 1 and 2 only one of
// v1 and v2 is supplied, yet stem "é/A" keeps the one locator "é/A" in both, and the Answer equals
// mask 3's. Only the positions distinguish the contributors: v1 at mask 1 (refs 3), v2 at mask 2
// (refs 3 after renumbering), both at mask 3 (refs 3 and 4).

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
  ar, bs, claimOfItems, column, E_ACUTE, handEvaluation, handInvocation, handReplay, hex, itemsOf, NAMES_T, PARTS_T, refsAt, refsHex, RUNS,
  SERIES, SERIES_PIN, seriesInputs, seriesModel, seriesRun, sha, sized, stemHex, tx, unhex, valueOf, verifySeries, type Asset, type Items6, type SeriesRun,
} from "./series-fixture.ts";
import { readFileSync } from "node:fs";

const SERIES_FILE = readFileSync(new URL("../../vectors/alg2/series.cbor", import.meta.url)).toString("hex");
const EXAMPLE = {
  answer: [74, "edbd4a9867873b5cc3f87c2730cf5e29f95150a8dee367a793714a014815a6a0"],
  candidates: [154, "0d051f367c7491f9305cf524bcceefa76b655e7cb4a9dc8e51e3dbfe007e2ce7"],
  invocation: [210, "4af80c794185149948ab7c9d24d5aff0b494ace691ea0aa91d3ae32dd7c70904"],
  evaluation: [76, "ac97eed575d01fec86df98106700745a5599f393d2c3330c2f1752267b0a99b6"],
  basis: [311, "3ac1ab19df905c374502a905dd6ea6191e8b632d9042ff0e19366edb212e5861"],
  replay: [98, "62e9cf5828dfeb4b60e0c762f897a41493c2285e866339f03463fce98b146157"],
} as const;
/** §36's concatenations: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [8, 3056, "49c2fa9a4ef65bbb8b18213bfd8cc673fcf9419397ee77e9db5bf1a44acb0c3f"],
  candidates: [14, 5908, "32497d75b6c9823d3b013fae04d23baeeaa6568e2577d97aa314afa3e52f8469"],
  invocation: [40, 7792, "3b74b227e1be9b527310026c30bd557a2cf6cbfa91024802e27f910dec991e94"],
  evaluation: [40, 3040, "89037a09ebf75f9e29b9560d577aec979c6098ab1b8dc69b709fc60b6efdafdc"],
  basis: [40, 11580, "6fa054724c599fda64e3313a5b59e7c97a7f5494ebbefa3f043abbf807e17bd3"],
  replay: [40, 3920, "b22f82ed71ee9a88ef88d85dd73fda479c1d32d98ee5322e38235d4c070370aa"],
  positions: [13, 244, "7adafbf2aa1c0da38b612df89194afb837f20d515690561d418eb9597302a57c"],
} as const;
/** §36's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [210, "70968065688d187f220bbe055863c470282355cf94aeb77c360b2b719dbb4c9a", "30000d074716696364433f56001614c0bbc69a91762999349ea2ecb3ec4628f0"],
  candidates: [214, "73f7f7526f276bb96e15ac9e28d55525e28716d4de418a3642c10394efbab0c1", "568e28c9f5cede5eda30f6fb8b97d6bcdc1e17304c2e298106d6fe31160c2bc9"],
  basis: [209, "e5ad10dab82e74dedfc4e964e6147aedb5a62773da3309af6b22e5c42b78c0e7", "291839e04add6b4d3d3977511a9c3c249ba8cdc09bbeaf34b0fd5e50c34bd601"],
  replay: [210, "4af80c794185149948ab7c9d24d5aff0b494ace691ea0aa91d3ae32dd7c70904", "62e9cf5828dfeb4b60e0c762f897a41493c2285e866339f03463fce98b146157"],
} as const;
type Level = keyof typeof LEVELS;

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
/** The payload of a pair, after the pair head and the type. */
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const cache = new Map<string, { items: Items6; run: ProgramRun }>();
function report(o: SeriesRun = {}) {
  const k = JSON.stringify(o);
  if (!cache.has(k)) {
    const p = seriesRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    // Series has no slots: no route and no decision is ever asked for.
    assert.deepEqual([p.log, p.seen.length], [[], 1], "one authorization of the use, no route");
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run });
  }
  return cache.get(k)!;
}
const GRAPH = graphOf(SERIES, []);

/** The hand pair of a relation of {locator} rows, and of {locator, scheme, version} rows. */
const namesHex = (locators: readonly string[]) => ar(NAMES_T, ar(...locators.map((l) => ar(tx(l)))));
const partsHex = (rows: readonly { locator: string; scheme: string; version: string }[]) =>
  ar(PARTS_T, ar(...rows.map((r) => ar(tx(r.locator), tx(r.scheme), tx(r.version)))));

// ---------------------------------------------------------------------------------------------
// Links on one path

/** The three operation runs of a path: parts, kept and names. */
interface Path { readonly name: string; readonly parts: OperationRun; readonly kept: OperationRun; readonly names: OperationRun }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null);
    return x.operation;
  };
  return { name: "run", parts: op(0), kept: op(1), names: op(2) };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  return { name: "calculation", parts: op(0), kept: op(1), names: op(2) };
}
const linksOf = (r: OperationRun) => r.links();
/**
 * The position octets of one path from its links alone: per locator in result order its contributor
 * count, then for each contributing kept position, ascending, that position, the parts position kept
 * there and the refs position behind that parts row. Every contributor is followed to its exact
 * External, and every rejected parts row too.
 */
function positionsOf(p: Path, m: ReturnType<typeof seriesModel>): number[] {
  const names = linksOf(p.names);
  const kept = linksOf(p.kept);
  const parts = linksOf(p.parts);
  assert.ok(names.kind === "project" && kept.kind === "where" && parts.kind === "project");
  // A separate model of the input: the bound refs are exactly the masked inputs, in order.
  assert.equal(enc(p.parts.input), refsHex(m.refs), `${p.name}: refs`);
  assert.equal(p.parts.inputSize, m.refs.length);
  // Both position maps: parts → refs and kept → parts.
  assert.deepEqual(parts.contributors, m.parts.map((r) => [r.refs]), `${p.name}: parts → refs`);
  assert.deepEqual(kept.kept, m.kept, `${p.name}: kept → parts`);
  assert.deepEqual(kept.decisions, m.decisions, `${p.name}: every decision, rejects included`);
  const out = [p.names.resultSize];
  for (let j = 0; j < p.names.resultSize; j += 1) {
    const contributors: number[] = names.contributors[j]!;
    out.push(contributors.length);
    assert.equal(payloadOf(enc(p.names.resultRow(j))), ar(tx(m.names[j]!.locator)), `${p.name}: locator ${j}`);
    for (const k of contributors) {
      const part: number = kept.kept[k]!;
      const r: number | undefined = parts.contributors[part]![0];
      out.push(k, part, r!);
      // Follow the contributor to its exact External: kept row = parts row, built from refs row r.
      assert.equal(enc(p.kept.resultRow(k)), enc(p.parts.resultRow(part)));
      const external: Asset = m.refs[r as number]!;
      const [scheme, locator, version] = external;
      assert.equal(payloadOf(enc(p.parts.inputRow(r!))), ar(ar(tx(scheme), tx(locator), tx(version))), `${p.name}: the External behind ${k}`);
      assert.equal(payloadOf(enc(p.parts.resultRow(part))), ar(tx(locator), tx(scheme), tx(version)));
      assert.equal(locator, m.names[j]!.locator);
    }
  }
  // Each rejected parts row leads to its own External too, which the model rejects.
  kept.decisions.forEach((d, i) => {
    if (d) return;
    const [scheme, locator, version] = m.refs[parts.contributors[i]![0]!]!;
    assert.equal(payloadOf(enc(p.kept.inputRow(i))), ar(tx(locator), tx(scheme), tx(version)));
    assert.equal(m.decisions[i], false);
  });
  return out;
}

// ---------------------------------------------------------------------------------------------

describe("§36: Series by hand", () => {
  test("508 octets at the published pin; byte for byte the vector file", () => {
    assert.deepEqual([unhex(SERIES).length, sha(SERIES)], SERIES_PIN);
    assert.equal(SERIES, SERIES_FILE);
  });
  test("the hand model alone: 48 locator rows, 52 kept rows and §36's position column over the 40 runs", () => {
    const models = RUNS.map(([mask, stem]) => seriesModel(mask, stem));
    assert.equal(models.reduce((n, m) => n + m.names.length, 0), 48);
    assert.equal(models.reduce((n, m) => n + m.kept.length, 0), 52);
    const [octets, distinct, digest] = column(models.map((m) => Buffer.from(m.positions).toString("hex")));
    assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
    // Mask 3 and "é/A": parts from refs 0,1,2,3,4,7,5,6; one locator with two contributors.
    const x = seriesModel(3, `${E_ACUTE}/A`);
    assert.deepEqual(x.parts.map((r) => r.refs), [0, 1, 2, 3, 4, 7, 5, 6]);
    assert.equal(Buffer.from(x.positions).toString("hex"), "01" + "02" + "000303" + "010404");
  });
});

describe("§36: the example and its level table", () => {
  test("mask 3, stem é/A: six items at the published sizes; the invocation, evaluation and Replay by hand", () => {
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
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([unhex(claim.invocation).length, sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifySeries(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });
});

describe("§36: the 40 reports", () => {
  test("every column concatenated without framing: distinct counts, octets and digests", () => {
    const all = RUNS.map(([mask, stem]) => report({ mask, stem }).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((x) => x[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
  });

  test("each run: actual results against the hand rows, Answer and Candidates their projections, invocation and evaluation by hand", () => {
    for (const [mask, stem] of RUNS) {
      const m = seriesModel(mask, stem);
      const { items: x, run } = report({ mask, stem });
      // The selected answer, and the designated versions as kept produced them.
      const results = [...runResults(run).map((r) => [r.label, enc(r.value)]), ["versions", enc(runPath(run).kept.result)]];
      assert.deepEqual(results, [
        ["locators", namesHex(m.names.map((n) => n.locator))],
        ["versions", partsHex(m.kept.map((k) => m.parts[k]!))],
      ], `${mask} ${JSON.stringify(stem)}`);
      assert.equal(x.invocation, handInvocation({ mask, stem }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.replay, handReplay(x.evaluation, x.basis));
      // The two embedded pairs of the Basis are those results, by field name (14 §1).
      const basis = arrayItems(x.basis);
      assert.equal(basis[10], ar(ar("0e", ar(ar(tx("locators"), NAMES_T))), ar(results[0]![1]!.slice(unhex(NAMES_T).length * 2 + 2))));
      assert.equal(basis[11], ar(ar("0e", ar(ar(tx("versions"), PARTS_T))), ar(results[1]![1]!.slice(unhex(PARTS_T).length * 2 + 2))));
    }
  });

  test("each run calculates from the transported Basis and verifies offline with no callback, at its own question only", () => {
    for (const [mask, stem] of RUNS) {
      const { items: x } = report({ mask, stem });
      assert.equal(stage(x.basis, GRAPH), "pass");
      assert.equal(verifySeries(claimOfItems(x), { mask, stem }).r.ok, true, `${mask} ${JSON.stringify(stem)}`);
    }
    // Under another stem the question differs.
    assert.equal(verifySeries(claimOfItems(report().items), { stem: `${E_ACUTE}/AB` }).r.ok, false);
  });

  test("masks 1 and 2 agree with each other and with mask 3 in the Answer and the positions' locators; the contributors differ", () => {
    const stem = `${E_ACUTE}/A`;
    const [a1, a2, a3] = [1, 2, 3].map((mask) => report({ mask, stem }).items);
    assert.equal(a1!.answer, a2!.answer);
    assert.equal(a1!.answer, a3!.answer);
    assert.deepEqual(seriesModel(1, stem).positions, seriesModel(2, stem).positions, "even the contributor positions agree");
    assert.notEqual(a1!.candidates, a2!.candidates, "v1 versus v2");
    assert.equal(seriesModel(0, stem).names.length, 0, "mask 0 is empty");
    assert.equal(report({ mask: 0, stem }).items.answer !== a3!.answer, true);
  });
});

describe("§36: positions from the real links, on execution and on calculation", () => {
  test("all 40 runs: every contributor and every reject followed to its External; both paths give the hand positions", () => {
    const run: number[][] = [];
    const calc: number[][] = [];
    for (const [mask, stem] of RUNS) {
      const m = seriesModel(mask, stem);
      const r = report({ mask, stem });
      const a = positionsOf(runPath(r.run), m);
      const b = positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m);
      assert.deepEqual(a, m.positions, `run ${mask} ${JSON.stringify(stem)}`);
      assert.deepEqual(b, a, `calculation ${mask} ${JSON.stringify(stem)}`);
      run.push(a);
      calc.push(b);
    }
    const [octets, distinct, digest] = column(run.map((p) => Buffer.from(p).toString("hex")));
    assert.deepEqual([distinct, octets, digest], COLUMNS.positions);
  });
  test("mask 3, é/A: 01 02 00 03 03 01 04 04; the row under other fails the scheme test, not the prefix", () => {
    const m = seriesModel(3, `${E_ACUTE}/A`);
    for (const p of [runPath(report().run), calculationPath(calculated(report().items.basis, GRAPH))]) {
      assert.equal(Buffer.from(positionsOf(p, m)).toString("hex"), "0102000303010404");
      const kept = linksOf(p.kept);
      assert.ok(kept.kind === "where");
      // parts position 5 is refs 7, ("other", "é/A", "v1"): rejected.
      assert.deepEqual([kept.decisions[5], linksOf(p.parts).kind === "project" && (linksOf(p.parts) as { contributors: number[][] }).contributors[5]], [false, [7]]);
    }
  });
});

describe("§36: edited Bases and selections", () => {
  const x = () => report().items;
  test("mask 1's Basis under mask 3's invocation and evaluation: calculation passes with one contributor (v1); verification fails", () => {
    const b1 = report({ mask: 1 }).items.basis;
    const calc = calculated(b1, GRAPH);
    const names = calculationPath(calc).names;
    assert.deepEqual(linksOf(names), { kind: "project", contributors: [[0]] });
    assert.equal(payloadOf(enc(calculationPath(calc).kept.resultRow(0))), ar(tx(`${E_ACUTE}/A`), tx("lab"), tx("v1")));
    const claim = claimOf(x().evaluation, b1, x().invocation);
    assert.equal(claim.replay, handReplay(x().evaluation, b1));
    assert.equal(verifySeries(claim).r.ok, false);
  });

  /** Replace the candidate rows alone (Basis item 11), preserving row order. */
  const editCandidates = (f: (rows: string[]) => string[]) => {
    const top = arrayItems(x().basis);
    const [type, record] = arrayItems(top[11]!);
    const [rows] = arrayItems(record!);
    top[11] = ar(type!, ar(ar(...f(arrayItems(rows!)))));
    return ar(...top);
  };
  const V2 = ar(tx(`${E_ACUTE}/A`), tx("lab"), tx("v2"));
  test("remove v2 from the candidate rows alone, or replace its version by v3 there alone: calculation and verification fail even with fresh digests", () => {
    assert.deepEqual(arrayItems(arrayItems(arrayItems(arrayItems(x().basis)[11]!)[1]!)[0]!), [ar(tx(`${E_ACUTE}/A`), tx("lab"), tx("v1")), V2]);
    for (const edited of [editCandidates((rows) => rows.filter((r) => r !== V2)), editCandidates((rows) => rows.map((r) => (r === V2 ? ar(tx(`${E_ACUTE}/A`), tx("lab"), tx("v3")) : r)))]) {
      assert.notEqual(edited, x().basis);
      assert.equal(stage(edited, GRAPH), "fail");
      // A fresh Replay over the edited Basis.
      assert.equal(verifySeries(claimOf(x().evaluation, edited, x().invocation)).r.ok, false);
    }
  });

  test("with refs empty both arguments still belong in the Basis; without stem the Basis fails the input check", () => {
    // refs empty: no row reaches the prefix, yet stem is demanded by the checked predicate (10 §2).
    const p = retain({ ...seriesInputs(), args: () => [["refs", valueOf(refsHex([]))], ["stem", valueOf(stemHex(`${E_ACUTE}/A`))]] });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const empty = itemsOf(p);
    assert.deepEqual(arrayItems(arrayItems(empty.basis)[6]!), [ar("00", refsHex([])), ar("01", stemHex(`${E_ACUTE}/A`))]);
    assert.equal(stage(empty.basis, GRAPH), "pass");
    assert.equal(verifySeries(claimOfItems(empty), {}, { ...seriesInputs(), args: () => [["refs", valueOf(refsHex([]))], ["stem", valueOf(stemHex(`${E_ACUTE}/A`))]] }).r.ok, true);
    const args = arrayItems(arrayItems(x().basis)[6]!);
    assert.deepEqual(args, [ar("00", refsHex(refsAt(3))), ar("01", stemHex(`${E_ACUTE}/A`))]);
    const withoutStem = (() => {
      const top = arrayItems(x().basis);
      top[6] = ar(args[0]!);
      return ar(...top);
    })();
    assert.equal(stage(withoutStem, GRAPH), "inputs");
  });

  test("selecting versions alone and designating locators gives invalid-binding at the root", () => {
    const p = seriesRun({ answers: ["versions"], candidates: ["locators"] });
    assert.equal(refusal(p.r.outcome), "invalid-binding []");
  });
});
