// Slice 3.60 (docs/alg2/3-60-unique.md), evidence 1: Unique of vectors/alg2/replay.md §44 on supplied
// relations, rebuilt byte for byte; the example, the level table and all eight columns over the 512
// runs; every refusal; the Positions of every success rebuilt from the hand model, from the actual
// links on execution and again from the Basis after transport, with the values compared at each
// hop, every left position checked even with equal keys; every success verified offline with no
// store; §44's controls and edited Bases under fresh digests, including the conditional success of
// (25,12)'s Basis under (25,15). Every expected figure is derived before the witness runs: the
// program by the hand encoder of ./unique-fixture.ts, every attachment and support row by its hand
// model, the Answer and Candidates by the hand result encoder, the invocation, evaluation and Replay
// by hand, and the Basis from §44's published digests.
//
// Does each request have a unique citation? Two requests for one key can share one citation; two
// distinct citations make a request ambiguous, and the whole instruction refuses. A miss says only
// that the selected rows held no match.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CalculationWork, calculateBasis, calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { runInstruction, runResults, type ProgramRun } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { inspectKey, inspectValue, makeValue, type OperationRun, type Value } from "../src/value.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, retain, valueOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { fresh } from "./calculation-fixture.ts";
import { claimOfItems, column, handReplay, itemsOf, sized, witnessRowHex, type Items6 } from "./pointed-fixture.ts";
import { decl, opd, X, I_ } from "./policy-fixture.ts";
import { rec, opt } from "./hand.ts";
import {
  AMBIGUOUS_44, answerHex, ar, askedAt, askedHex, askedRowP, attach, availableAt, availableHex, candidatesHex, clean, detailsHex, E, hex, int,
  sha, supportHex, tx, unhex, UNIQUE, UNIQUE_FILE, UNIQUE_PIN, uniqueEvaluation, uniqueInputs, uniqueInvocation, uniqueModel, uniqueRun, unique,
  verifyUnique, ASKED_ROW, ASKED_T, okModel, type AskedRow, type UniqueModel, type UniqueRun, type UniqueSuccess,
} from "./unique-fixture.ts";
import { pairHex, payloadOf } from "./helpers/claims.ts";

/** §44's example at (31,13): [octets, SHA-256]. */
const EXAMPLE = {
  answer: [499, "46bec986f986c5a2f4d79ade7317a126161bb5ce2b04cc843c7645be7cdfc544"],
  candidates: [1338, "dddb5bd53801eb26ed886882091f06a45eb5d6822e26f0f0d5904ffe236299fa"],
  invocation: [767, "d378dd08ef1f163ad35abb57e3c1bfe3c5fa5eadcc92e949912ef4672378b869"],
  evaluation: [76, "a346cc91aa54f8b219306170bcf268079a6820ab24b08d707d209fbeacf623f5"],
  basis: [2052, "6ef63965451641e2bc0413e41be3c82f404c1e83e02236a6f380a7817d9f4431"],
  replay: [98, "fadfe50d19b2b71433f9f3e961fd74852f982db80f867d64913e4d1d12df3fdc"],
} as const;
const POSITIONS_31_13 = [13, "3588445b054ba8e3a9a86a75946e88d48eb7d4063456dfcc0ef8f76faa8d9d2f"] as const;
/** §44's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [767, "620d28c53bb93314c5ac8b8e114ff8e90d51e0557c106184787dafd980744e45", "25555d001da6ad782f5279870da1d1a65e300a83b732a9cf529434d00c86c867"],
  candidates: [771, "f33558695d51f6db5e92f18f27c955a796bb26ca66ebdcedb44724b79b1de22a", "5d734fe28bb4862cc36935f25c1cc3f66b9db81e10c5cb6af854268e22576dfa"],
  basis: [766, "df7b3222feabadf6e3e23829aee9e29ad9b1a0b04a4c482b7b6f409cc15c866a", "616c11b624a56c534ada84efeb04560e0e3c752cbc22682e7cac19f2be3e7f4c"],
  replay: [767, "d378dd08ef1f163ad35abb57e3c1bfe3c5fa5eadcc92e949912ef4672378b869", "fadfe50d19b2b71433f9f3e961fd74852f982db80f867d64913e4d1d12df3fdc"],
} as const;
type Level = keyof typeof LEVELS;
/** §44's concatenations: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [24, 105780, "3392bbba11e5df89dbdfa013dd4681489f0a81a36248a4921c0a96fed95f23b4"],
  candidates: [180, 263692, "924ca477ec43d4044544514cf107d847db4d9371602218f75556937acb45200a"],
  invocation: [416, 210432, "98d9eee0e217e1424386b4b8a860c0f453fe0114ca190a4a04474daffd325e15"],
  evaluation: [416, 31616, "202fd300d1e8edbe452c8b641e20d5f8dcc2e405d97ec1912077099c3783ff5d"],
  basis: [416, 452076, "2fd93f5bfce96791467dbc32a5d74b5adb6f0dbba43a938721060de380eb32d2"],
  replay: [416, 40768, "1ccf6c17e2beebf82242b450f356eb590b2795d649a2f88eff8e3dd6076c2dfa"],
  positions: [100, 3264, "cff9e833917cb8db358b1e967457632414b248d895c499d2250671f524b2ae48"],
  either: [25, 111924, "d7b5f146197ac81c416be4659c413ed14b3afe93fb3f30dceb1cb96c41774ddb"],
} as const;
const REFUSAL = [64, "f3500239ddeefecf27d968bf3ba588220ca75e079672478b2a83118ed6bdc0fd"] as const;
/** §44's table at (31,13): id, right input position, authored position, support row. */
const TABLE_31_13 = [["a", null, null, 0], ["b", 0, 0, 1], ["c", 0, 0, 1], ["d", 2, 2, 3], ["e", 1, 3, 2]] as const;

const streamHex = (s: readonly number[]) => s.map((n) => n.toString(16).padStart(2, "0")).join("");
export const RUNS: readonly (readonly [number, number])[] = Array.from({ length: 512 }, (_, i) => [i >> 4, i & 15] as const);
const GRAPH = graphOf(UNIQUE, []);

type Report = { readonly ok: true; items: Items6; run: ProgramRun } | { readonly ok: false; refusal: string; text: string };
const cache = new Map<string, Report>();
function report(o: UniqueRun = {}): Report {
  const k = JSON.stringify(o);
  if (!cache.has(k)) {
    const p = uniqueRun(o);
    assert.deepEqual(p.log, [], "no route");
    if (p.r.outcome.ok) cache.set(k, { ok: true, items: itemsOf(p), run: p.r.outcome.run });
    else {
      assert.equal(p.r.record, null);
      assert.equal(p.r.basis, null);
      assert.equal(p.r.links, null);
      cache.set(k, { ok: false, refusal: hex(resultBytes(encodeObservation(p.r.outcome.observation))), text: refusal(p.r.outcome) });
    }
  }
  return cache.get(k)!;
}
const success = (left: number, right: number) => {
  const r = report({ left, right });
  assert.ok(r.ok, `(${left},${right}) succeeds`);
  return r;
};

// ---------------------------------------------------------------------------------------------
// Paths: found and shown, on execution or calculation

interface Path { readonly name: string; readonly found: OperationRun; readonly shown: OperationRun }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
    return x.operation;
  };
  return { name: "run", found: op(0), shown: op(1) };
}
function calculationPath(calc: BasisCalculation, name = "calculation"): Path {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  const found = op(0);
  assert.equal(calculationInstruction(calc, 0, 0).executed && (calculationInstruction(calc, 0, 0) as { operation: string }).operation, "attach");
  return { name, found, shown: op(1) };
}

/**
 * §44's Positions of one path from its links alone, comparing values at each hop: both bound inputs
 * row by row, every left position's typed key, its group and the exact right row or its miss (the
 * single-row query and the bulk links agreeing), every right row's key, then every support row back
 * through shown's contributors to the details rows it came from.
 */
export function positionsOf(p: Path, model: UniqueModel): number[] {
  const m: UniqueSuccess = okModel(model);
  const u: OperationRun = p.found;
  assert.equal(u.kind, "attach");
  assert.equal(pairHex(u.input), askedHex(m.asked), `${p.name}: asked`);
  assert.equal(pairHex(u.rightInput!), availableHex(m.available), `${p.name}: available`);
  m.asked.forEach((r, i) => assert.equal(payloadOf(pairHex(u.inputRow(i))), askedRowP(r), `${p.name}: asked ${i}`));
  m.available.forEach((r, j) => assert.equal(payloadOf(pairHex(u.rightRow(j))), witnessRowHex(r), `${p.name}: available ${j}`));
  assert.equal(pairHex(u.result), detailsHex(m), `${p.name}: details`);
  assert.equal(pairHex(p.shown.result), supportHex(m), `${p.name}: support`);
  assert.equal(pairHex(p.shown.input), pairHex(u.result), `${p.name}: shown reads found.rows`);
  const links = u.links();
  assert.ok(links.kind === "attach");
  const keyHex = (role: string, target: string) => ar(tx(role), target);
  // Every right row's key F, requested or not.
  m.available.forEach((r, j) => assert.equal(payloadOf(pairHex(inspectKeyValue(u, "right", j))), keyHex(r.role, r.target)));
  const shown = p.shown.links();
  assert.ok(shown.kind === "project");
  const out = [u.inputSize, u.rightSize, p.shown.resultSize];
  for (let i = 0; i < u.inputSize; i += 1) {
    const r: AskedRow = m.asked[i]!;
    assert.equal(payloadOf(pairHex(u.leftKey(i))), keyHex(r.role, r.target), `${p.name}: key ${i}`);
    const [left, right]: [number, number | null] = u.attachmentSources(i);
    assert.deepEqual(links.attached[i], [left, right], `${p.name}: bulk and single agree at ${i}`);
    assert.equal(left, i);
    assert.equal(right, m.right[i], `${p.name}: right of ${i}`);
    const g: number | null = links.groups[i] ?? null;
    if (right === null) {
      assert.equal(g, null, `${p.name}: a miss names no group`);
    } else {
      if (g === null) assert.fail("a hit names a group");
      assert.deepEqual(u.group(g), [right], "a singleton group");
      assert.equal(pairHex(u.groupKey(g)), pairHex(u.leftKey(i)));
      assert.equal(payloadOf(pairHex(u.rightRow(right))), witnessRowHex(m.available[right]!), `${p.name}: the exact right row`);
    }
    const row = arrayItems(payloadOf(pairHex(u.resultRow(i))));
    assert.equal(row[0], askedRowP(r), `${p.name}: left of ${i}`);
    assert.equal(row[1], right === null ? ar() : ar(payloadOf(pairHex(u.rightRow(right)))), `${p.name}: right of ${i}`);
    const k: number = shown.contributors.findIndex((c) => c.includes(i));
    assert.equal(k, m.supportRow[i], `${p.name}: support row of ${i}`);
    assert.equal(payloadOf(pairHex(p.shown.resultRow(k))), ar(row[1]!), `${p.name}: support ${k} is {right} of ${i}`);
    out.push(right === null ? 0 : 1 + right, k);
  }
  return out;
}
/** The typed key of one row: the left key, or the key of the one group that holds a right position. */
function inspectKeyValue(u: OperationRun, role: "left" | "right", j: number): Value {
  // The key expression of that role reaches this row on inspection, even an unrequested right row.
  assert.ok(inspectKey(u, role, j) !== null);
  if (role === "left") return u.leftKey(j);
  const holding: number[] = [];
  for (let g = 0; g < u.storage().groups; g += 1) if (u.group(g).includes(j)) holding.push(g);
  assert.equal(holding.length, 1, "each right position is in exactly one group");
  return u.groupKey(holding[0]!);
}

// ---------------------------------------------------------------------------------------------

describe("§44: Unique by hand and its model", () => {
  test("655 octets at the published pin, byte for byte the vector file", () => {
    assert.deepEqual([unhex(UNIQUE).length, sha(UNIQUE)], UNIQUE_PIN);
    assert.equal(UNIQUE, UNIQUE_FILE);
  });
  test("the hand model: (31,13)'s table and Positions; 96 refusals, 416 successes, 1,008 attachments, 464 with Some", () => {
    const m = okModel(uniqueModel(31, 13));
    assert.ok(m.ok);
    assert.deepEqual(m.available.map((r) => r.position), [0, 3, 2]);
    assert.deepEqual(TABLE_31_13.map(([id]) => id), m.asked.map((r) => r.id));
    TABLE_31_13.forEach(([, local, authored, s], i) => {
      assert.equal(m.right[i], local);
      assert.equal(local === null ? null : m.available[local]!.position, authored);
      assert.equal(m.supportRow[i], s);
    });
    assert.equal(streamHex(m.positions), clean("05 03 04  00 00  01 01  01 01  03 03  02 02"));
    assert.deepEqual([unhex(streamHex(m.positions)).length, sha(streamHex(m.positions))], POSITIONS_31_13);
    let refusals = 0;
    let attachments = 0;
    let some = 0;
    for (const [l, r] of RUNS) {
      const x = uniqueModel(l, r);
      if (!x.ok) {
        refusals += 1;
        continue;
      }
      attachments += x.right.length;
      some += x.right.filter((h) => h !== null).length;
    }
    assert.deepEqual([refusals, RUNS.length - refusals, attachments, some], [96, 416, 1008, 464]);
    // Only the repeated key refuses: left masks with b or c, right masks with authored 0 and 1.
    const leftRefusing = new Set(RUNS.filter(([l, r]) => !uniqueModel(l, r).ok).map(([l]) => l));
    const rightRefusing = new Set(RUNS.filter(([l, r]) => !uniqueModel(l, r).ok).map(([, r]) => r));
    assert.equal(leftRefusing.size, 24);
    assert.deepEqual([...rightRefusing].sort((x, y) => x - y), [3, 7, 11, 15]);
    // §44's named runs.
    assert.equal(uniqueModel(31, 15).ok, false);
    const m25 = uniqueModel(25, 15);
    assert.ok(m25.ok && m25.right.every((h) => h === null || m25.available[h]!.position >= 2));
    const m310 = uniqueModel(31, 0);
    assert.ok(m310.ok && m310.support.length === 1 && m310.support[0] === null);
    const m015 = uniqueModel(0, 15);
    assert.ok(m015.ok && m015.support.length === 0 && m015.right.length === 0);
  });
});

describe("§44: the example, the level table and the 512 runs", () => {
  test("(31,13): six items at the published sizes; invocation, evaluation, Replay, Answer and Candidates by hand; Positions", () => {
    const r = success(31, 13);
    const x = r.items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    const m = okModel(uniqueModel(31, 13));
    assert.equal(x.answer, clean(answerHex(m)));
    assert.equal(x.candidates, clean(candidatesHex(m)));
    assert.equal(x.invocation, uniqueInvocation({ left: 31, right: 13 }));
    assert.equal(x.evaluation, uniqueEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [0, 0], "no request and no authentication");
    assert.equal(streamHex(positionsOf(runPath(r.run), m)), streamHex(m.positions));
  });

  test("the level table: each Invocation and Replay; each claim verifies offline only at its own level", () => {
    const x = success(31, 13).items;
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
      for (const chosen of claims.keys()) assert.equal(verifyUnique(claim, { left: 31, right: 13, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });

  test("all 512 runs: each column of the 416 successes, the Positions stream and Answer or refusal over every run", () => {
    const all: Items6[] = [];
    const positions: string[] = [];
    const either: string[] = [];
    let refusals = 0;
    for (const [l, r] of RUNS) {
      const m = uniqueModel(l, r);
      const x = report({ left: l, right: r });
      assert.equal(x.ok, m.ok, `(${l},${r})`);
      if (!x.ok) {
        assert.ok(!m.ok);
        refusals += 1;
        assert.equal(x.text, `ambiguous [["instructions",0]]`, `(${l},${r})`);
        assert.equal(x.refusal, clean(AMBIGUOUS_44));
        either.push(x.refusal);
        continue;
      }
      const s = okModel(m);
      all.push(x.items);
      either.push(x.items.answer);
      positions.push(streamHex(s.positions));
      assert.equal(x.items.answer, clean(answerHex(s)), `(${l},${r}) answer`);
      assert.equal(x.items.candidates, clean(candidatesHex(s)), `(${l},${r}) candidates`);
    }
    assert.equal(refusals, 96);
    assert.deepEqual(sized(AMBIGUOUS_44), REFUSAL);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((i) => i[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
    const [po, pd, ph] = column(positions);
    assert.deepEqual([pd, po, ph], COLUMNS.positions, "positions");
    const [eo, ed, eh] = column(either);
    assert.deepEqual([ed, eo, eh], COLUMNS.either, "answer or refusal");
  });

  test("every success: Positions from the model, from execution and from the transported Basis; offline verification with no store", () => {
    for (const [l, r] of RUNS) {
      const m = uniqueModel(l, r);
      if (!m.ok) continue;
      const x = success(l, r);
      const want = streamHex(m.positions);
      assert.equal(streamHex(positionsOf(runPath(x.run), m)), want, `run (${l},${r})`);
      assert.deepEqual(runResults(x.run).map((o) => [o.label, pairHex(o.value)]), [["support", clean(supportHex(m))]]);
      const calc = calculated(x.items.basis, GRAPH);
      assert.equal(streamHex(positionsOf(calculationPath(calc), m)), want, `calculation (${l},${r})`);
      assert.equal(x.items.invocation, uniqueInvocation({ left: l, right: r }), `(${l},${r})`);
      assert.equal(x.items.evaluation, uniqueEvaluation(x.items.invocation));
      assert.equal(verifyUnique(claimOfItems(x.items), { left: l, right: r }).r.ok, true, `(${l},${r})`);
    }
  });
});

describe("§44: from support to the exact rows, and §44's named runs", () => {
  test("(31,13): from each support row through every contributor, request, key and group to the exact witness or a miss", () => {
    const x = success(31, 13);
    const m = uniqueModel(31, 13);
    assert.ok(m.ok);
    for (const p of [runPath(x.run), calculationPath(calculated(x.items.basis, GRAPH))]) {
      const shown = p.shown.links();
      assert.ok(shown.kind === "project");
      // None, Some(authored 0), Some(authored 3), Some(authored 2).
      assert.deepEqual(shown.contributors, [[0], [1, 2], [4], [3]], p.name);
      for (let k = 0; k < p.shown.resultSize; k += 1) {
        for (const i of shown.contributors[k]!) {
          const [, right] = p.found.attachmentSources(i);
          const id: string = m.asked[i]!.id;
          assert.equal(right === null ? null : m.available[right]!.position, TABLE_31_13[i]![2], `${p.name}: ${id}`);
          // The support row is the right field of each contributor, compared as a value.
          const support = arrayItems(payloadOf(pairHex(p.shown.resultRow(k))));
          const detail = arrayItems(payloadOf(pairHex(p.found.resultRow(i))));
          assert.equal(support[0], detail[1]);
        }
      }
      // b and c ask the same key and share one group and one right row; that is not ambiguity.
      const links = p.found.links();
      assert.ok(links.kind === "attach");
      assert.equal(links.groups[1], links.groups[2]);
      assert.deepEqual(p.found.group(links.groups[1]!), [0]);
    }
  });

  test("(31,14): the same positions lead to another citation for b and c; both results change", () => {
    const a13 = uniqueModel(31, 13);
    const a14 = uniqueModel(31, 14);
    assert.ok(a13.ok && a14.ok);
    assert.deepEqual(a14.available.map((r) => r.position), [1, 3, 2]);
    assert.deepEqual(a14.right, a13.right);
    assert.equal(a14.available[a14.right[1]!]!.position, 1);
    const x13 = success(31, 13).items;
    const x14 = success(31, 14).items;
    assert.notEqual(x13.answer, x14.answer);
    assert.notEqual(x13.candidates, x14.candidates);
    assert.equal(streamHex(a13.positions), streamHex(a14.positions));
  });

  test("(31,15) refuses ambiguous at instructions[0] with no output; (25,15) succeeds with the duplicate key unrequested; (31,0) one support row; (0,15) empty", () => {
    const r = report({ left: 31, right: 15 });
    assert.ok(!r.ok);
    assert.equal(r.text, `ambiguous [["instructions",0]]`);
    const m = okModel(uniqueModel(25, 15));
    assert.ok(m.ok);
    assert.deepEqual(m.asked.map((x) => x.id), ["a", "d", "e"]);
    const x = success(25, 15);
    assert.equal(streamHex(positionsOf(runPath(x.run), m)), streamHex(m.positions));
    // The duplicate key's group of two stays in the index.
    const found = runPath(x.run).found;
    assert.equal(found.storage().groups, 3);
    assert.equal(found.storage().positions, 4);
    const miss = success(31, 0);
    assert.equal(pairHex(runPath(miss.run).shown.result), clean(supportHex(uniqueModel(31, 0))));
    assert.equal(runPath(miss.run).shown.resultSize, 1);
    const empty = success(0, 15);
    assert.deepEqual([runPath(empty.run).found.resultSize, runPath(empty.run).shown.resultSize], [0, 0]);
    // None establishes nothing about any store: the explanation stops at the supplied relations.
    const ev = arrayItems(miss.items.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [0, 0]);
    assert.equal(arrayItems(arrayItems(miss.items.basis)[9]!).length, 0, "no request entry");
  });
});

// ---------------------------------------------------------------------------------------------
// Controls and edited Bases

/** Replace the available argument of a Basis (argument ordinal 1) with another pair. */
function withAvailable(basis: string, pair: string): string {
  const top = arrayItems(basis);
  const args = arrayItems(top[6]!);
  assert.equal(args.length, 2);
  assert.equal(arrayItems(args[1]!)[0], int(1));
  args[1] = ar(int(1), pair);
  top[6] = ar(...args);
  return ar(...top);
}
const bsOf = (h: string) => "5820" + h;

describe("§44: controls", () => {
  test("(31,13) with only available changed to mask 15 in the Basis: well typed, the calculation meets ambiguity and fails; verification fails", () => {
    const x = success(31, 13).items;
    const edited = withAvailable(x.basis, availableHex(availableAt(15)));
    assert.notEqual(sha(edited), sha(x.basis));
    const r = checkBasisInputs(fresh(edited), GRAPH);
    assert.ok(r.ok, "the 4.11 inputs still hold: a well-typed input");
    const meter = new CalculationWork();
    assert.equal(calculateBasis(r.inputs, meter).ok, false);
    assert.equal(meter.ambiguities, 1, "the failure is the ambiguity, during calculation");
    assert.equal(meter.negatives, 1);
    assert.equal(meter.expression.attachments, 0, "no row formed");
    const claim = claimOf(x.evaluation, edited, x.invocation);
    assert.equal(claim.replay, handReplay(x.evaluation, edited), "a fresh Replay digest");
    assert.equal(verifyUnique(claim, { left: 31, right: 13 }).r.ok, false);
  });

  test("(25,12)'s Basis under (25,15): the two unrequested witnesses disappear, both results agree, the calculation succeeds; verification fails", () => {
    const x15 = success(25, 15).items;
    const x12 = success(25, 12).items;
    assert.deepEqual([x12.answer, x12.candidates], [x15.answer, x15.candidates], "both results agree");
    const calc = calculated(x12.basis, GRAPH);
    const m12 = okModel(uniqueModel(25, 12));
    assert.ok(m12.ok);
    assert.deepEqual(m12.available.map((r) => r.position), [3, 2], "the received right relation and its new positions");
    assert.equal(streamHex(positionsOf(calculationPath(calc), m12)), streamHex(m12.positions));
    assert.notEqual(streamHex(m12.positions), streamHex(okModel(uniqueModel(25, 15)).positions));
    const claim = claimOf(x15.evaluation, x12.basis, x15.invocation);
    assert.equal(claim.replay, handReplay(x15.evaluation, x12.basis));
    const { r, meter } = verifyUnique(claim, { left: 25, right: 15 });
    assert.equal(r.ok, false, "the original question had all four rows");
    // The Evaluation agrees. Dropping two right rows shortens the Basis, so its length
    // alone decides the comparison. The verifier must stop before comparing Replay.
    assert.ok(x12.basis.length < x15.basis.length);
    assert.deepEqual([meter.bases.equalities, meter.bases.equalityOctets], [1, 0]);
    assert.deepEqual([meter.comparisons, meter.comparedOctets], [2, 76]);
  });

  test("an available row delivered twice before the Set forms: nothing changes", () => {
    const once = valueOf(availableHex(availableAt(13)));
    const { type, value } = inspectValue(once);
    const rows = value as readonly unknown[];
    assert.equal(rows.length, 3);
    const twice = makeValue(type, [rows[1], ...rows]);
    assert.ok(twice.ok);
    assert.equal(pairHex(twice.value), pairHex(once));
    const base = uniqueInputs({ left: 31, right: 13 });
    const p = retain({ ...base, args: () => [base.args()[0]!, ["available", twice.value]] });
    assert.ok(p.r.outcome.ok);
    assert.deepEqual(itemsOf(p), success(31, 13).items);
  });

  test("(31,15) through a projected key: attach to {role, target} on the whole row; b and c get Some of one key with two producers", () => {
    const KEY_ROW = rec(["role", "02"], ["target", "0a"]);
    const KEY_T = ar("0d", KEY_ROW);
    const v2 = (n: string) => X.field(X.field(X.row, "value"), n);
    const program = unique({
      found: attach(opd("asked"), opd("keyed", "rows"), E, X.row),
      after: [],
      outputs: [
        decl.out("support", ar("0d", rec(["right", opt(KEY_ROW)])), opd("shown", "rows")),
        decl.out("details", ar("0d", rec(["left", ASKED_ROW], ["right", opt(KEY_ROW)])), opd("found", "rows")),
      ],
    });
    // keyed precedes found: rebuild with keyed first.
    const keyed = decl.ins("keyed", I_.project(opd("available"), X.record(["role", v2("role")], ["target", v2("target")])));
    const items = arrayItems(program);
    const ins = arrayItems(items[6]!);
    items[6] = ar(keyed, ...ins);
    const edited = ar(...items);
    void KEY_T;
    const p = uniqueRun({ left: 31, right: 15, program: edited });
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    const run = p.r.outcome.run;
    const keyedRun = runInstruction(run, 0);
    const found = runInstruction(run, 1);
    assert.ok(keyedRun.executed && keyedRun.operation && found.executed && found.operation);
    const kl = keyedRun.operation.links();
    assert.ok(kl.kind === "project");
    const [, right] = found.operation.attachmentSources(1);
    const [, right2] = found.operation.attachmentSources(2);
    assert.equal(right, right2, "b and c receive Some of one key");
    assert.equal(kl.contributors[right!]!.length, 2, "with two producers");
    assert.deepEqual(kl.contributors[right!]!.map((j) => availableAt(15)[j]!.position), [0, 1]);
  });
});
