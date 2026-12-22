// Slice 3.60 (docs/alg2/3-60-unique.md), evidence 2: UniqueCite of vectors/alg2/replay.md §45 on the
// two stores of §22, rebuilt byte for byte with the exact supplied imports Cite (§43) and Unique
// (§44); all eight columns of the 50 runs and both refusals; every success verified after transport;
// at (31,0,0) both b and c followed separately from Some through the actual calls, ports, union roles,
// decisions, both component uses of each read, the reused entries, signed responses, observations and
// receipts to a's body at the authored position, on execution and after transport, and again at
// (31,0,4) and (31,2,3) with their misses; both unrequested rows at (25,0,1); the call entries and
// callbacks; the import and call-site faults; the changed choices, the withheld R deliveries, the
// idle selection and the two binding faults before any read. Every expected figure is derived before
// the witness runs: the programs by the hand encoder of ./unique-fixture.ts, every attachment by its
// hand model over §43's model of the union, the Answer and Candidates by the hand result encoder, the
// invocation and evaluation by hand, each call item by the hand call encoder, and the remaining items
// from §45's published digests.
//
// Did both selections name one citation? None means the selection supplied no matching row, never
// that a store lacks one.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest } from "../src/replay.ts";
import { calculationContributors, calculationInstruction, calculationRead, calculationUse, calculationUses, CalculationWork, calculateBasis,
  type BasisCalculation } from "../src/calculation.ts";
import { runCalls, traceBytes, traceEntries, traceEntry, traceInstance } from "../src/calls.ts";
import {
  checkProgram, resolveProgram, runCall, runEntries, runEntry, runInstanceInstruction, runInstances, runSequence, runStepInstance, type ProgramRun,
} from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { rowEvidence } from "../src/response.ts";
import { contributorsAt } from "../src/strict.ts";
import { demandAt } from "../src/demands.ts";
import { sequenceStep } from "../src/sequence.ts";
import { linkPosition } from "../src/produce.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof } from "../src/retain.ts";
import type { OperationRun, Value } from "../src/value.ts";
import { calculated, fresh, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, valueOf } from "./retain-fixture.ts";
import { author, J, K } from "./hand.ts";
import { storesOf } from "./accord-fixture.ts";
import { transport } from "./reproduce-fixture.ts";
import { basisItem, claimOf, evaluationItem } from "./question-fixture.ts";
import { BODY, L0, pointersAt, qPtr, R0, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { callHex, valuePairHex } from "./invocation-fixture.ts";
import { table } from "./calls-fixture.ts";
import { claimOfItems, column, handReplay, itemsOf, sized, witnessRowHex, type Items6 } from "./pointed-fixture.ts";
import { citeModel, CITE_PIN } from "./cite-fixture.ts";
import { decl, opd } from "./policy-fixture.ts";
import {
  a, AMBIGUOUS_45, answerHex, ar, askedRowP, availableHex, bs, candidatesHex, citeEvaluation, CITE, clean, detailsHex, hex, int,
  okModel, pickedCall, POINTED, sha, supportHex, TRIPLES, tx, unhex, unique, UNIQUE, UNIQUE_CITE, UNIQUE_CITE_FILE, UNIQUE_CITE_PIN,
  uniqueCite, uniqueCiteArgHexes, uniqueCiteInputs, uniqueCiteInvocation, uniqueCiteModel, uniqueCiteRun, verifyUniqueCite, E,
  type UniqueCiteRun, type UniqueModel, type UniqueSuccess,
} from "./unique-fixture.ts";
import { pairHex, payloadOf } from "./helpers/claims.ts";

/** §45's example at (31,0,0): [octets, SHA-256]. */
const EXAMPLE = {
  answer: [258, "a6b04dd56d8a794727b3cc25f5252fb74b2a05356a1275d8577567ca98445327"],
  candidates: [860, "c3f2f76166bdfa2afb01fd72915f980a3631a01ea80a2c91c07de63b9be772bf"],
  invocation: [459, "9a064c192d6d9d4ae4dcea9654bae97edf90bfccde4fde2fd161bc0e9027f4a9"],
  evaluation: [1086, "902a50750c857aab1dacb8421c06196f496403803025d8302ed1b8b5a5d7ada2"],
  basis: [2542, "2824bbc21a114027c04d12a35e7b8b17117b5aaf653cb3fd043ea1bfe1df7e08"],
  replay: [98, "4bab23fe4c617f9c82ee34edca6750dcc60836db1e06dd687bf0d897c6a96436"],
} as const;
const POSITIONS_31_0_0 = [13, "b6145bc794ca9b9d09566c2c47761af5e3acbba852ed8993206c680c3eed4b90"] as const;
/** §45's level table: [Invocation octets, Invocation SHA-256, Replay SHA-256]. */
const LEVELS = {
  answer: [459, "c5590c8961c964501f893021c6e211c4d098709e2115733960c34d6bb26e32ae", "b5eb051fe845aa896d941464814d3596ab1200ffefb32053a1a2c6d2320c406a"],
  candidates: [463, "e79a82671573ce48cea5492e74f7dc851d0109c76dace711a044c0c92147f6f0", "34269a96f4b9cbfba67d36021375abf36a198a3a0ec9ab8c9eed3e3ee5c2ca4c"],
  basis: [458, "70a1960530de6dc20b5a5a74631b14b82b7899f6a864c6d62a878f09be5744df", "a627f28942a2d26483959612b532d40444690028c398054454dcdfbd53ec4471"],
  replay: [459, "9a064c192d6d9d4ae4dcea9654bae97edf90bfccde4fde2fd161bc0e9027f4a9", "4bab23fe4c617f9c82ee34edca6750dcc60836db1e06dd687bf0d897c6a96436"],
} as const;
type Level = keyof typeof LEVELS;
/** §45's concatenations: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [10, 12710, "c8ea0a6d856398265632db9592bafc062b53d8f7704cb75fe4b01ceffbcde3e3"],
  candidates: [14, 35684, "5cfe8bfa1cb1e449d1e9b3758578aaca932a527276394ea0c144117433ae0186"],
  invocation: [48, 19832, "4019e541d08b43f3bf2749b91c7c0a4e317266cd3e0569c4a95142c3a5ad7b29"],
  evaluation: [48, 52128, "708eaea972b6c9d5d0a163009cb865666711a7b29b2d678534eb6b372fd07e88"],
  basis: [48, 114220, "102601b1f77001bd4c399813df6b2f2a93b16044698efe81ca932c40ee1e2c72"],
  replay: [48, 4704, "33d23d22feadc04c5a669626fda6720bae17fab8f1cc17a4123b781358700fd9"],
  positions: [15, 524, "755a40ae38bd1b64fa455049737213cd56dbb24017bc5ca385e36cd119148372"],
  either: [11, 12868, "c9a35802673f2f813314595bfea35f3dd2981bb468802e91e153f374c7792eed"],
} as const;
const REFUSAL = [79, "1b13ec444447ec5c7fe3fcafd5bcadb4a948e56dcfca549305a8b35ed917dc4f"] as const;
const SITE = `ambiguous [["instructions",1],["instructions",0]]`;

const streamHex = (s: readonly number[]) => s.map((n) => n.toString(16).padStart(2, "0")).join("");
const GRAPH = graphOf(UNIQUE_CITE, [CITE, POINTED, UNIQUE]);
const label = (o: UniqueCiteRun) => `(${o.left ?? 31},${o.x ?? 0},${o.y ?? 1})`;

type Report = { readonly ok: true; items: Items6; run: ProgramRun; p: ReturnType<typeof uniqueCiteRun> } | { readonly ok: false; refusal: string; text: string };
const cache = new Map<string, Report>();
const keyOf = (o: UniqueCiteRun) => JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
function report(o: UniqueCiteRun): Report {
  const k = keyOf(o);
  if (!cache.has(k)) {
    const p = uniqueCiteRun(o);
    if (p.r.outcome.ok) cache.set(k, { ok: true, items: itemsOf(p), run: p.r.outcome.run, p });
    else {
      assert.deepEqual([p.r.record, p.r.basis, p.r.links], [null, null, null], "no partial record, Basis or links");
      cache.set(k, { ok: false, refusal: hex(resultBytes(encodeObservation(p.r.outcome.observation))), text: refusal(p.r.outcome) });
    }
  }
  return cache.get(k)!;
}
const at = (left: number, x: number, y: number) => {
  const r = report({ left, x, y });
  assert.ok(r.ok, `(${left},${x},${y}) succeeds`);
  return r;
};

// ---------------------------------------------------------------------------------------------
// Paths through the four entered instances, on execution or after transport

/** Unique's found and shown, Cite's both and each Pointed child's kept with its seen rows. */
interface Side { readonly instance: number; readonly kept: OperationRun; readonly port: Value }
interface Path {
  readonly name: string;
  readonly cite: number;
  readonly unique: number;
  readonly found: OperationRun;
  readonly shown: OperationRun;
  readonly both: OperationRun;
  readonly sides: readonly [Side, Side];
  /** picked's selected port and the available argument checked received. */
  readonly picked: Value;
  readonly available: Value;
}
function runPath(run: ProgramRun): Path {
  const op = (instance: number, k: number) => {
    const x = runInstanceInstruction(run, instance, k);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined, `instance ${instance} instruction ${k}`);
    return x.operation;
  };
  const picked = runCall(run, 0, 0);
  const checked = runCall(run, 0, 1);
  assert.ok(picked.executed && checked.executed);
  assert.deepEqual(picked.ports.map((p) => p.label), ["witnesses"]);
  assert.deepEqual(checked.ports.map((p) => p.label), ["support", "details"]);
  const side = (k: number): Side => {
    const c = runCall(run, picked.child, k);
    assert.ok(c.executed);
    assert.deepEqual(runInstanceInstruction(run, c.child, 2), { executed: false }, "Pointed's shown is idle");
    return { instance: c.child, kept: op(c.child, 1), port: c.ports[0]!.value };
  };
  assert.deepEqual(runInstanceInstruction(run, picked.child, 3), { executed: false }, "Cite's shown is idle");
  return {
    name: "run", cite: picked.child, unique: checked.child, found: op(checked.child, 0), shown: op(checked.child, 1), both: op(picked.child, 2),
    sides: [side(0), side(1)], picked: picked.ports[0]!.value, available: checked.arguments[1]!,
  };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (instance: number, k: number) => {
    const x = calculationInstruction(calc, instance, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  const callAt = (instance: number, k: number) => {
    const c = calculationInstruction(calc, instance, k);
    assert.ok(c.executed && c.operation === "call");
    return c;
  };
  const picked = callAt(0, 0);
  const checked = callAt(0, 1);
  const side = (k: number): Side => {
    const c = callAt(picked.child, k);
    assert.deepEqual(calculationInstruction(calc, c.child, 2), { executed: false });
    return { instance: c.child, kept: op(c.child, 1), port: c.ports[0]! };
  };
  assert.deepEqual(calculationInstruction(calc, picked.child, 3), { executed: false });
  return {
    name: "calculation", cite: picked.child, unique: checked.child, found: op(checked.child, 0), shown: op(checked.child, 1),
    both: op(picked.child, 2), sides: [side(0), side(1)], picked: picked.ports[0]!, available: checked.arguments[1]!,
  };
}

/** §44's Positions at the input of Unique, from the links alone, with the details and support values. */
function positionsOf(p: Path, model: UniqueModel): number[] {
  const m: UniqueSuccess = okModel(model);
  const u: OperationRun = p.found;
  assert.equal(pairHex(u.rightInput!), availableHex(m.available), `${p.name}: available`);
  assert.equal(pairHex(u.result), clean(detailsHex(m)), `${p.name}: details`);
  assert.equal(pairHex(p.shown.result), clean(supportHex(m)), `${p.name}: support`);
  const shown = p.shown.links();
  assert.ok(shown.kind === "project");
  const out = [u.inputSize, u.rightSize, p.shown.resultSize];
  for (let i = 0; i < u.inputSize; i += 1) {
    assert.equal(payloadOf(pairHex(u.inputRow(i))), askedRowP(m.asked[i]!));
    const [, right]: [number, number | null] = u.attachmentSources(i);
    assert.equal(right, m.right[i], `${p.name}: right of ${i}`);
    const k: number = shown.contributors.findIndex((c) => c.includes(i));
    out.push(right === null ? 0 : 1 + right, k);
  }
  return out;
}

/**
 * From one details row with Some, through the attachment's right position to Unique's available
 * argument, which is picked's selected port and Cite's both.rows, through each union role to that
 * call's selected port, its kept row and the seen row. Returns each [call ordinal, seen position].
 */
function followDetail(p: Path, i: number): [number, number][] {
  const [, right] = p.found.attachmentSources(i);
  assert.ok(right !== null, "a Some");
  const row = pairHex(p.found.rightRow(right));
  assert.equal(pairHex(p.available), pairHex(p.found.rightInput!), `${p.name}: Unique's available is its argument`);
  assert.equal(pairHex(p.available), pairHex(p.picked), `${p.name}: the argument is picked's selected port`);
  assert.equal(pairHex(p.picked), pairHex(p.both.result), `${p.name}: the port is Cite's both.rows`);
  assert.equal(pairHex(p.both.resultRow(right)), row, `${p.name}: the same row of both`);
  const out: [number, number][] = [];
  for (const [role, q] of p.both.unionSources(right)) {
    const side = p.sides[role === "left" ? 0 : 1];
    const input = role === "left" ? p.both.inputRow(q) : p.both.rightRow(q);
    assert.equal(pairHex(input), row, `${p.name}: the exact row of ${role} ${q}`);
    assert.equal(pairHex(role === "left" ? p.both.input : p.both.rightInput!), pairHex(side.port), `${p.name}: the union operand is that call's port`);
    const kept = side.kept.links();
    assert.ok(kept.kind === "where");
    const seen = kept.kept[q]!;
    assert.equal(kept.decisions[seen], true);
    assert.equal(pairHex(side.kept.resultRow(q)), row);
    assert.equal(pairHex(side.kept.inputRow(seen)), row, `${p.name}: the child's seen row`);
    out.push([role === "left" ? 0 : 1, seen]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------

describe("§45: UniqueCite by hand and its model", () => {
  test("1,351 octets at the published pin, byte for byte the vector file; Cite and Unique at their pins", () => {
    assert.deepEqual([unhex(UNIQUE_CITE).length, sha(UNIQUE_CITE)], UNIQUE_CITE_PIN);
    assert.equal(UNIQUE_CITE, UNIQUE_CITE_FILE);
    assert.equal(sha(CITE), CITE_PIN[1]);
    assert.equal(sha(UNIQUE), "bec406b33c8249037795e77d81f3c7f40efbbfd29021bcc4924f14aa7bbd3900");
  });

  test("the model: §45's table, only (31,0,1) and (31,1,0) refuse, 190 attachments with 64 Some, (31,0,0)'s Positions", () => {
    let attachments = 0;
    let some = 0;
    const refusing: string[] = [];
    for (const [l, x, y] of TRIPLES) {
      const m = uniqueCiteModel(l, x, y);
      // The union of the two selections is §43's both, in its order.
      assert.deepEqual(m.available.map((r) => r.position), citeModel(x, y).both.map((b) => b.row.position));
      if (!m.ok) {
        refusing.push(`${l},${x},${y}`);
        continue;
      }
      attachments += m.right.length;
      some += m.right.filter((h) => h !== null).length;
    }
    assert.deepEqual(refusing, ["31,0,1", "31,1,0"]);
    assert.deepEqual([attachments, some], [190, 64]);
    const m = okModel(uniqueCiteModel(31, 0, 0));
    assert.equal(streamHex(m.positions), clean("05 01 02  00 00  01 01  01 01  00 00  00 00"));
    assert.deepEqual([unhex(streamHex(m.positions)).length, sha(streamHex(m.positions))], POSITIONS_31_0_0);
    // The table's six lines.
    assert.deepEqual(okModel(uniqueCiteModel(31, 0, 4)).positions, m.positions, "(31,0,4): same results");
    const m25 = okModel(uniqueCiteModel(25, 0, 1));
    assert.deepEqual([m25.available.length, m25.right, m25.support], [2, [null, null, null], [null]]);
    const m23 = okModel(uniqueCiteModel(31, 2, 3));
    assert.deepEqual(m23.available.map((r) => r.position), [3, 2], "the quotes row is second on the right");
    assert.deepEqual(m23.right, [null, null, null, 1, 0]);
    assert.deepEqual(okModel(uniqueCiteModel(31, 4, 4)).right, [null, null, null, null, null]);
  });
});

describe("§45: the example, the level table and the 50 runs", () => {
  test("(31,0,0): six items, the hand invocation, evaluation, Replay, Answer and Candidates; four entered calls in order", () => {
    const r = at(31, 0, 0);
    const x = r.items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    const m = uniqueCiteModel(31, 0, 0);
    assert.equal(x.answer, clean(answerHex(m)));
    assert.equal(x.candidates, clean(candidatesHex(m)));
    assert.equal(x.invocation, uniqueCiteInvocation({ left: 31, x: 0, y: 0 }));
    assert.equal(x.evaluation, citeEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [2, 4], "two requests, four authentications");
    assert.equal(streamHex(positionsOf(runPath(r.run), m)), streamHex(okModel(m).positions));
    assert.equal(runInstances(r.run), 5);
  });

  test("the level table: each Invocation and Replay; each claim verifies after transport only at its own level", () => {
    const x = at(31, 0, 0).items;
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const inv = arrayItems(x.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      const [octets, digest, replay] = LEVELS[level];
      assert.deepEqual([unhex(invocation).length, sha(invocation), sha(claim.replay)], [octets, digest, replay], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        assert.equal(verifyUniqueCite(claim, { left: 31, x: 0, y: 0, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });

  test("all 50 runs: the columns over 48 successes, the Positions at Unique's input, Answer or refusal; the two refusals of 79 octets", () => {
    const all: Items6[] = [];
    const positions: string[] = [];
    const either: string[] = [];
    for (const [l, x, y] of TRIPLES) {
      const m = uniqueCiteModel(l, x, y);
      const r = report({ left: l, x, y });
      assert.equal(r.ok, m.ok, `(${l},${x},${y})`);
      if (!r.ok) {
        assert.equal(r.text, SITE);
        assert.equal(r.refusal, clean(AMBIGUOUS_45));
        either.push(r.refusal);
        continue;
      }
      const s = okModel(m);
      all.push(r.items);
      either.push(r.items.answer);
      positions.push(streamHex(s.positions));
      assert.equal(r.items.answer, clean(answerHex(s)), `(${l},${x},${y})`);
      assert.equal(r.items.candidates, clean(candidatesHex(s)), `(${l},${x},${y})`);
      assert.equal(r.items.invocation, uniqueCiteInvocation({ left: l, x, y }));
      assert.equal(r.items.evaluation, citeEvaluation(r.items.invocation));
    }
    assert.deepEqual(sized(AMBIGUOUS_45), REFUSAL);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((i) => i[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
    const [po, pd, ph] = column(positions);
    assert.deepEqual([pd, po, ph], COLUMNS.positions);
    const [eo, ed, eh] = column(either);
    assert.deepEqual([ed, eo, eh], COLUMNS.either);
  });

  test("every success after transport: Positions from execution and calculation, verification under its own question", () => {
    for (const [l, x, y] of TRIPLES) {
      const m = uniqueCiteModel(l, x, y);
      if (!m.ok) continue;
      const r = at(l, x, y);
      const want = streamHex(m.positions);
      assert.equal(streamHex(positionsOf(runPath(r.run), m)), want);
      assert.equal(streamHex(positionsOf(calculationPath(calculated(r.items.basis, GRAPH)), m)), want);
      assert.equal(verifyUniqueCite(claimOfItems(r.items), { left: l, x, y }).r.ok, true, `(${l},${x},${y})`);
    }
  });
});

// ---------------------------------------------------------------------------------------------

describe("§45: from Some to a's body, on execution and after transport", () => {
  test("(31,0,0): b and c separately from Some to the same witness; both selections reach both store copies of authored position 0", () => {
    const r = at(31, 0, 0);
    const m = okModel(uniqueCiteModel(31, 0, 0));
    for (const p of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
      const shown = p.shown.links();
      assert.ok(shown.kind === "project");
      // Support: None (a, d, e), Some (b, c).
      assert.deepEqual(shown.contributors, [[0, 3, 4], [1, 2]], p.name);
      const b = followDetail(p, 1);
      const c = followDetail(p, 2);
      assert.deepEqual(b, [[0, 0], [1, 0]], `${p.name}: b through one and two to seen 0`);
      assert.deepEqual(c, b, `${p.name}: c to the same witness`);
      assert.equal(m.available[0]!.position, 0);
      for (const i of [0, 3, 4]) assert.equal(p.found.attachmentSources(i)[1], null, `${p.name}: a miss among the selected rows`);
    }
  });

  test("(31,0,4) and (31,2,3): only the first selection supplies position 0; d and e succeed with the quotes row second; every decision", () => {
    const expect: Record<string, Record<number, [number, number][]>> = {
      "0,4": { 1: [[0, 0]], 2: [[0, 0]] },
      "2,3": { 3: [[0, 3]], 4: [[1, 2]] },
    };
    for (const [x, y] of [[0, 4], [2, 3]] as const) {
      const r = at(31, x, y);
      const cm = citeModel(x, y);
      for (const p of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
        [cm.one, cm.two].forEach((seen, s) => {
          const kept = p.sides[s]!.kept.links();
          assert.ok(kept.kind === "where");
          assert.deepEqual(kept.decisions, [0, 1, 2, 3].map((i) => i === seen), `${p.name}: call ${s} decides every row, a miss included`);
        });
        for (const [i, paths] of Object.entries(expect[`${x},${y}`]!)) assert.deepEqual(followDetail(p, Number(i)), paths, `${p.name} (${x},${y}) ${i}`);
        const m = okModel(uniqueCiteModel(31, x, y));
        m.right.forEach((h, i) => { if (h === null) assert.equal(p.found.attachmentSources(i)[1], null); });
      }
    }
  });

  test("(25,0,1): no request names the two positions; both unrequested rows are recovered with their keys", () => {
    const r = at(25, 0, 1);
    for (const p of [runPath(r.run), calculationPath(calculated(r.items.basis, GRAPH))]) {
      assert.equal(p.found.rightSize, 2);
      const links = p.found.links();
      assert.ok(links.kind === "attach");
      assert.deepEqual(links.attached, [[0, null], [1, null], [2, null]]);
      assert.deepEqual(p.found.storage(), { requests: 3, references: 0, groups: 1, positions: 2 });
      assert.deepEqual(p.found.group(0), [0, 1], `${p.name}: the unrequested group of two stays`);
      for (const j of [0, 1]) {
        assert.equal(payloadOf(pairHex(p.found.rightRow(j))), witnessRowHex(okModel(uniqueCiteModel(25, 0, 1)).available[j]!));
        // Each unrequested row still came from one selection.
        const sources = p.both.unionSources(j);
        assert.deepEqual(sources, [[j === 0 ? "left" : "right", 0]]);
      }
      assert.equal(pairHex(p.shown.result), clean(supportHex(uniqueCiteModel(25, 0, 1))), "three misses project to one None");
    }
  });

  test("both component uses of each read: entries, responses, receipts, observations and a's body at the authored position; then after transport", () => {
    for (const [x, y] of [[0, 0], [0, 4], [2, 3]] as const) {
      const { run, p } = at(31, x, y);
      const cm = citeModel(x, y);
      const seq = runSequence(run);
      const path = runPath(run);
      assert.deepEqual([runStepInstance(run, 0), runStepInstance(run, 1)], [path.sides[0].instance, path.sides[1].instance]);
      assert.equal(runEntries(run), 2);
      assert.deepEqual([0, 1].map((e) => [runEntry(run, e).name, runEntry(run, e).uses]), [["L", [[0, 0], [1, 0]]], ["R", [[0, 1], [1, 1]]]], "the second read reuses both entries");
      [cm.one, cm.two].forEach((seen, s) => {
        if (seen === null) return;
        const read = runInstanceInstruction(run, path.sides[s]!.instance, 0);
        assert.ok(read.executed && read.read !== null && read.read !== undefined);
        const copies = contributorsAt(read.read, seen);
        assert.deepEqual(copies.map((c) => [c.demand, c.row]), [[0, seen], [1, seen]], "L then R");
        for (const c of copies) {
          const demand = demandAt(sequenceStep(seq, s).demands, c.demand);
          assert.ok(demand.mode === "strict");
          const ev = rowEvidence(demand.response, c.row);
          assert.equal(hex(ev.ref), a);
          assert.equal(hex(ev.body), hex(BODY.a!));
          assert.equal(ev.position, cm.both.find((b) => b.seen === seen)!.row.position, "the authored position");
          const position = linkPosition(p.r.links!, c.demand);
          for (const role of ["observation", "receipt"] as const) {
            const auth = replayRecordProof(p.r.record!, position, 0, role, 0);
            const h = c.demand === 0 ? L0 : R0;
            const { o, z } = stipulated(qPtr(h, a), pointersAt(h, "a").resp);
            const proof = evaluationAuthentication(replayRecordEvaluation(p.r.record!), auth);
            assert.equal(hex(proof.ref), sha(hex(role === "observation" ? o : z)));
            assert.equal(hex(proof.proof), hex(author(role === "observation" ? o : z)));
          }
          assert.equal(replayRecordEntry(p.r.record!, position).entry, c.demand);
        }
      });
      // After transport: each contributing copy reaches its own signed response.
      const items = at(31, x, y).items;
      const calc = calculated(items.basis, GRAPH);
      const cp = calculationPath(calc);
      const basis = basisItem(items.basis);
      const evi = evaluationItem(items.evaluation);
      assert.equal(evaluationAuthentications(evi), 4);
      assert.equal(calculationUses(calc), 4);
      const { L, R } = storesOf();
      const received = transport([L, R], ["L", "R"], items.evaluation);
      for (const [rr, side] of cp.sides.entries()) {
        const read = calculationInstruction(calc, side.instance, 0);
        assert.ok(read.executed && read.operation === "read");
        assert.equal(read.read, rr);
        const where = side.kept.links();
        assert.ok(where.kind === "where");
        const seen = where.kept[0] ?? 0;
        const copies = calculationContributors(calc, read.read, seen);
        assert.equal(copies.length, calculationRead(calc, read.read).width);
        for (const c of copies) {
          const use = calculationUse(calc, c.use);
          const q = basisRequest(basis, use.entry);
          const request = evaluationRequest(evi, use.entry);
          const h = q.name === "L" ? L0 : R0;
          assert.equal(received.at[use.entry]!.q, qPtr(h, a));
          assert.deepEqual([request.name, request.index, request.strict], [q.name, "pointers", true]);
          const held = received.held(use.entry);
          assert.equal(hex(held.response!), pointersAt(h, "a").resp);
          assert.deepEqual(held.candidates.map(hex), [hex(BODY.a!)]);
          assert.ok(q.response.form === "rows");
          assert.equal(pairHex(q.response.rows), pairHex(side.kept.input));
          const { o } = stipulated(qPtr(h, a), pointersAt(h, "a").resp);
          assert.deepEqual(request.authorities.map((t) => [hex(t.issuer), hex(t.observer), hex(t.observation)]), [[K, J, sha(hex(o))]]);
        }
      }
    }
  });

  test("the calls enter in order [0], [0,0], [0,1], [1]; four uses of two requests; two store callbacks", () => {
    for (const [l, x, y] of [[31, 0, 0], [31, 4, 4], [25, 0, 1]] as const) {
      const o = uniqueCiteInputs({ left: l, x, y });
      const log: unknown[] = [];
      const r = runCalls(o.selection(), o.args(), ["support"], ["details"], "replay", false, null, o.table(log) as never, o.assignments as never, [], () => true);
      assert.ok(r.outcome.ok);
      const t = r.diagnostic!;
      assert.equal(traceEntries(t), 4);
      assert.deepEqual([0, 1, 2, 3].map((i) => traceEntry(t, i).path), [[0], [0, 0], [0, 1], [1]]);
      assert.deepEqual([0, 1, 2, 3].map((i) => traceInstance(t, i)), [1, 2, 3, 4]);
      // checked's entry carries asked and picked.witnesses.
      const root = sha(report({ left: l, x, y }).ok ? at(l, x, y).items.invocation : "");
      const args = uniqueCiteArgHexes({ left: l, x, y });
      const witnesses = pairHex(runPath(at(l, x, y).run).picked);
      assert.equal(hex(traceBytes(t, 3)), callHex(root, 1, [valuePairHex(valueOf(args[4]!)), witnesses]));
      const answers = (log as { kind: string }[]).filter((c) => c.kind === "answer");
      assert.equal(answers.length, 2, "one answer callback per store; the second read reuses both");
    }
  });
});

// ---------------------------------------------------------------------------------------------

const withheldR: Vary = (s) => {
  const answer = pointersAt(R0, "a");
  withhold(s.R!, qPtr(R0, a), answer.resp, answer.bodies);
};

describe("§45: import and call sites, changed choices, withheld deliveries and idle selection", () => {
  test("spare without F appended to Unique: invalid-program at imports[1], instructions[2]; picked selecting only claims fails at instructions[1]", () => {
    const spare = unique({ after: [decl.ins("spare", ar(tx("attach"), opd("asked"), opd("available"), E))] });
    const root = uniqueCite({ uniquePin: sha(spare) });
    const r = resolveProgram(unhex(sha(root)), table([root, CITE, POINTED, spare]).lookup);
    assert.equal(refusal(r as never), `invalid-program [["imports",1],["instructions",2]]`);
    const claimsOnly = uniqueCite({ picked: pickedCall(["claims"]) });
    const c = checkProgram(unhex(claimsOnly));
    assert.equal(refusal(c as never), `invalid-program [["instructions",1]]`);
  });

  test("(31,0,4)'s Basis under (31,0,0): the calculation follows only the first selection; verification fails with a fresh Replay", () => {
    const x00 = at(31, 0, 0).items;
    const b04 = at(31, 0, 4).items.basis;
    const p = calculationPath(calculated(b04, GRAPH));
    assert.deepEqual(followDetail(p, 1), [[0, 0]]);
    assert.deepEqual(followDetail(calculationPath(calculated(x00.basis, GRAPH)), 1), [[0, 0], [1, 0]]);
    const claim = claimOf(x00.evaluation, b04, x00.invocation);
    assert.equal(claim.replay, handReplay(x00.evaluation, b04));
    const { r, meter } = verifyUniqueCite(claim, { left: 31, x: 0, y: 0 });
    assert.equal(r.ok, false);
    // The two Bases have equal length. The first difference is y's numerator, after
    // 66 octets through the arguments header, keys (50), who (38), x (7) and five
    // octets for the entry header, ordinal, pair header, Number tag and fraction header.
    const beforeY = 66 + 50 + 38 + 7 + 5;
    const original = unhex(x00.basis), changed = unhex(b04);
    assert.equal(original.length, changed.length);
    assert.equal(original.findIndex((v, i) => v !== changed[i]), beforeY);
    assert.deepEqual([original[beforeY], changed[beforeY]], [0, 4]);
    assert.deepEqual([meter.bases.equalities, meter.bases.equalityOctets], [1, beforeY + 1]);
    assert.deepEqual([meter.comparisons, meter.comparedOctets], [2, 1086 + beforeY + 1]);
  });

  test("only y changed to 1 in (31,0,0)'s Basis: the received inputs reach the second call and meet ambiguity; no result; verification fails", () => {
    const x00 = at(31, 0, 0).items;
    const top = arrayItems(x00.basis);
    const args = arrayItems(top[6]!);
    assert.deepEqual(args.map((g) => arrayItems(g)[0]), [int(0), int(1), int(2), int(3), int(4)]);
    args[3] = ar(int(3), ar("01", ar(int(1), int(1))));
    top[6] = ar(...args);
    const edited = ar(...top);
    const r = checkBasisInputs(fresh(edited), GRAPH);
    assert.ok(r.ok, "well typed");
    const meter = new CalculationWork();
    assert.equal(calculateBasis(r.inputs, meter).ok, false);
    assert.equal(meter.ambiguities, 1);
    assert.equal(meter.expression.attachments, 0);
    assert.equal(stage(edited, GRAPH), "fail");
    assert.equal(verifyUniqueCite(claimOf(x00.evaluation, edited, x00.invocation), { left: 31, x: 0, y: 0 }).r.ok, false);
  });

  test("R withheld: (31,0,0) does not verify and a fresh (31,0,1) is incomplete before the attachment; the same at (31,4,4)", () => {
    assert.equal(verifyUniqueCite(claimOfItems(at(31, 0, 0).items), { left: 31, x: 0, y: 0, vary: withheldR }).r.ok, false);
    const fresh01 = uniqueCiteRun({ left: 31, x: 0, y: 1, vary: withheldR });
    assert.equal(refusal(fresh01.r.outcome), `incomplete [["instructions",0],["instructions",0],["instructions",0]]`);
    assert.equal(verifyUniqueCite(claimOfItems(at(31, 4, 4).items), { left: 31, x: 4, y: 4, vary: withheldR }).r.ok, false);
    assert.equal(refusal(uniqueCiteRun({ left: 31, x: 4, y: 4, vary: withheldR }).r.outcome),
      `incomplete [["instructions",0],["instructions",0],["instructions",0]]`, "L alone cannot establish five misses");
  });

  test("(31,0,1) selecting only witnesses: two rows, checked idle; designating details is invalid-binding at the root; denying checked's flow is invalid-binding at instructions[1]; neither reads", () => {
    const o = uniqueCiteInputs({ left: 31, x: 0, y: 1 });
    const log: unknown[] = [];
    const r = runCalls(o.selection(), o.args(), ["witnesses"], [], "replay", false, null, o.table(log) as never, o.assignments as never, [], () => true);
    assert.ok(r.outcome.ok, refusal(r.outcome));
    assert.equal(runCall(r.outcome.run, 0, 1).executed, false, "checked is idle");
    assert.equal(arrayItems(payloadOf(pairHex(runPath0(r.outcome.run)))).length, 2);
    const designated: unknown[] = [];
    const d = runCalls(o.selection(), o.args(), ["witnesses"], ["details"], "replay", false, null, o.table(designated) as never, o.assignments as never, [], () => true);
    assert.equal(refusal(d.outcome), "invalid-binding []");
    assert.deepEqual(designated, [], "before any read");
    const denied: unknown[] = [];
    const n = runCalls(o.selection(), o.args(), ["witnesses"], [], "replay", false, null, o.table(denied) as never, o.assignments as never, [],
      (x) => !(x.kind === "argument" && x.path.length === 0 && x.ordinal === 1));
    assert.equal(refusal(n.outcome), `invalid-binding [["instructions",1]]`);
    assert.deepEqual(denied, [], "before any read");
    // With the selection of §45 the same denial is the same fault, before the ambiguity.
    const both: unknown[] = [];
    const s = runCalls(o.selection(), o.args(), ["support"], ["details"], "replay", false, null, o.table(both) as never, o.assignments as never, [],
      (x) => !(x.kind === "argument" && x.path.length === 0 && x.ordinal === 1));
    assert.equal(refusal(s.outcome), `invalid-binding [["instructions",1]]`);
    assert.deepEqual(both, []);
  });
});

const runPath0 = (run: ProgramRun): Value => {
  const c = runCall(run, 0, 0);
  assert.ok(c.executed);
  return c.ports[0]!.value;
};
