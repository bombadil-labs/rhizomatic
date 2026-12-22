// Slice 3.59 (docs/alg2/3-59-union.md), evidence 2: Cite of vectors/alg2/replay.md §43 on the two
// stores of §22, rebuilt byte for byte with Pointed as its supplied import; all six columns of the 25
// runs and the restricted run; calculation and offline verification after transport; for §43's
// examples both paths from each claim through shown, both, the selected child port, the kept row and
// the seen row, to each component use, its entry, response, receipt, observation and a's body at the
// authored position, on execution and after transport; every decision on a miss; parent and child
// call identities, use order, reuse, authentication counts and actual callbacks; (0,0) at all four
// levels; the substituted Basis and the changed witness; (0,0) under the two restrictions, the swapped
// Bases and R withheld on each binding. Every expected figure is derived before the witness runs: the
// programs by the hand encoder of ./cite-fixture.ts, every kept row, union row and claim by its hand
// model, the invocation and evaluation by hand, each call item by the hand call encoder, and the
// remaining items from §43's published digests.
//
// Did both calls select the same citation? At (0,0) both roles lead to authored position 0: four
// paths, one citation. At (0,1) the same claim has two distinct citations. A role is an operand of the
// union, a call is an entered instance and an authored position is a citation: each counts apart.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest } from "../src/replay.ts";
import { CalculationWork, calculationContributors, calculationInstruction, calculationQuestion, calculationRead, calculationReads, calculationUse,
  calculationUses, type BasisCalculation } from "../src/calculation.ts";
import { runCalls, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance } from "../src/calls.ts";
import {
  runCall, runChild, runEntries, runEntry, runInstanceInstruction, runInstances, runInstruction, runResults, runSequence, runStepInstance,
  type ProgramRun,
} from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { rowEvidence } from "../src/response.ts";
import { contributorsAt } from "../src/strict.ts";
import { demandAt } from "../src/demands.ts";
import { sequenceStep } from "../src/sequence.ts";
import { linkPosition } from "../src/produce.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof } from "../src/retain.ts";
import type { OperationRun, Value } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, valueOf } from "./retain-fixture.ts";
import { storesOf } from "./accord-fixture.ts";
import { author, J, K } from "./hand.ts";
import { transport } from "./reproduce-fixture.ts";
import { basisItem, claimOf, evaluationItem } from "./question-fixture.ts";
import { BODY, L0, pointersAt, qPtr, R0, stipulated, withhold, type Vary } from "./rows-fixture.ts";
import { callHex, restriction, valuePairHex } from "./invocation-fixture.ts";
import { handReplay, itemsOf, pointedRun, column, sized, witnessRowHex, claimOfItems, type Items6 } from "./pointed-fixture.ts";
import {
  a, ar, argHexesOf, bs, CITE, CITE_FILE, CITE_PIN, citeInputs, citeModel, citeRun, claimsHex, clean, CLAIMS_T, handEvaluation, handInvocation, hex,
  int, PAIRS, POINTED, POINTED_PIN, RESTRICTIONS, sha, tx, unhex, verifyCite, witnessesHex, WITNESSES_T, type CiteModel, type CiteRun,
} from "./cite-fixture.ts";
import { pairHex, payloadOf } from "./helpers/claims.ts";

/** §43's example at (0,1): [octets, SHA-256]. */
const EXAMPLE = {
  answer: [114, "db6ed9d4088df1c703c117925c3d369348646db1132456d4da4f8f6ffd10ec87"],
  candidates: [441, "6d5c96381c2a25de9c1e7b66d30334f094b0a25dd73af5d7dcfe92794e6fcc74"],
  invocation: [206, "7c60d0b6b88f368f17c4af18d372eb488ae2f563295b825a01382414efb16c4d"],
  evaluation: [1086, "d7207c485da0696cbe91fb4e8e52510609769c4c5f03a9344abec0efe780aed9"],
  basis: [1868, "6798c14e70a0fbedea770e338ef0ed36ccb291206a99f7ea1b6f2b564d903e96"],
  replay: [98, "c0e404d4fb66d270785cf5979602312a0d952b60a9a02332aaede7e2cdc4818b"],
} as const;
/** §43's concatenations over the 25 runs: [distinct, octets, SHA-256]. */
const COLUMNS = {
  answer: [7, 3255, "6aac77f1e44154cc8037efa1a16748f10403cde8783a0b163c9d7189efd28220"],
  candidates: [11, 9851, "b0c716176c7e4fdf96d37c0843d568618e14347bffd1888106e471a0e88c4d2c"],
  invocation: [25, 5150, "1192e03a32289e0516e10517da16ff4a22db9461184e54b30b398dffe892d956"],
  evaluation: [25, 27150, "f41992a5af6aa2402adae6c458931d4ead56bef844a96a03cd0567c838225ee6"],
  basis: [25, 45526, "11ccd89da05a02d0fb9d438e69c0a0433cdcf57ed56892b7aa7f9b9abb424e80"],
  replay: [25, 2450, "7f20ca0e6f17533dd36b8fe87bbeacff2558f854ca70411a10ad4a12ff8703a0"],
} as const;
/** §43's restricted run at (0,0): [octets, SHA-256]. */
const RESTRICTED = {
  invocation: [220, "acfee07720c3e98a3b89a67f11f89d9707a2ebe5aa86c3fa594f348657c4bbb2"],
  evaluation: [1086, "2e83b4eaad4914c75f0928bcb48b7118de5b8c69f1e9840e8b436e9d37406bbb"],
  basis: [1766, "fafe623cbbd5e46938c4f100d86e9c63203811c9f9db327e447939c37d4fc433"],
  replay: [98, "6f10e02b204997e95494e8fc888eab25c021b6e9c89471e2d3a5194c92c68c8c"],
} as const;
/** §43's table: positions on a in both.rows order, contributors to each row, distinct claims. */
const TABLE: readonly (readonly [number, number, readonly number[], readonly (readonly (0 | 1)[])[], number])[] = [
  [0, 0, [0], [[0, 1]], 1],
  [0, 1, [0, 1], [[0], [1]], 1],
  [1, 0, [0, 1], [[1], [0]], 1],
  [0, 4, [0], [[0]], 1],
  [4, 0, [0], [[1]], 1],
  [2, 3, [3, 2], [[1], [0]], 2],
  [4, 4, [], [], 0],
];

const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof citeRun> }>();
const keyOf = (o: CiteRun) => JSON.stringify({ ...o, vary: o.vary === undefined ? undefined : String(o.vary), decide: undefined });
function report(o: CiteRun = {}) {
  const k = keyOf(o);
  if (!cache.has(k)) {
    const p = citeRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const at = (x: number, y: number) => report({ x, y });
const GRAPH = graphOf(CITE, [POINTED]);

// ---------------------------------------------------------------------------------------------
// One path: one, two, both and shown, on execution or after transport

/** The child's kept witness row on one side: its instance, the kept run and its read's seen rows. */
interface Side { readonly instance: number; readonly kept: OperationRun; readonly port: Value }
interface Path { readonly name: string; readonly both: OperationRun; readonly shown: OperationRun; readonly sides: readonly [Side, Side] }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null && x.operation !== undefined);
    return x.operation;
  };
  const side = (k: number): Side => {
    const c = runCall(run, 0, k);
    assert.ok(c.executed);
    assert.deepEqual(c.ports.map((p) => p.label), ["witnesses"], "only witnesses is selected");
    const kept = runInstanceInstruction(run, c.child, 1);
    assert.ok(kept.executed && kept.operation !== null && kept.operation !== undefined);
    assert.deepEqual(runInstanceInstruction(run, c.child, 2), { executed: false }, "the child's shown is idle");
    return { instance: c.child, kept: kept.operation, port: c.ports[0]!.value };
  };
  return { name: "run", both: op(2), shown: op(3), sides: [side(0), side(1)] };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (instance: number, k: number) => {
    const x = calculationInstruction(calc, instance, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  const side = (k: number): Side => {
    const c = calculationInstruction(calc, 0, k);
    assert.ok(c.executed && c.operation === "call");
    assert.deepEqual(calculationInstruction(calc, c.child, 2), { executed: false }, "the child's shown is idle");
    return { instance: c.child, kept: op(c.child, 1), port: c.ports[0]! };
  };
  return { name: "calculation", both: op(0, 2), shown: op(0, 3), sides: [side(0), side(1)] };
}

/**
 * Both directions of one path against the hand model: each claim through shown's contributors to
 * both, each both row through its one or two roles to the selected port of that call, the port's
 * row to the child's kept row at position 0 and its seen position, with every child decision, misses
 * included. Returns, per claim, the (role, seen position) paths.
 */
function followClaims(p: Path, m: CiteModel): [ordinal: 0 | 1, seen: number][][] {
  assert.equal(pairHex(p.both.result), witnessesHex(m), `${p.name}: both`);
  assert.equal(pairHex(p.shown.result), claimsHex(m), `${p.name}: claims`);
  [m.one, m.two].forEach((seen, s) => {
    const side = p.sides[s]!;
    const kept = side.kept.links();
    assert.ok(kept.kind === "where");
    assert.deepEqual(kept.decisions, [0, 1, 2, 3].map((i) => i === seen), `${p.name}: every decision of call ${s}, a miss included`);
    assert.deepEqual(kept.kept, seen === null ? [] : [seen]);
    assert.equal(pairHex(side.port), pairHex(side.kept.result), `${p.name}: the selected port is the kept rows`);
    assert.equal(pairHex(s === 0 ? p.both.input : p.both.rightInput!), pairHex(side.port), `${p.name}: the union's ${s === 0 ? "left" : "right"} operand is that port`);
  });
  const shown = p.shown.links();
  assert.ok(shown.kind === "project");
  return m.claims.map((c, j) => {
    assert.equal(payloadOf(pairHex(p.shown.resultRow(j))), ar(tx(c.role), c.target), `${p.name}: claim ${j}`);
    assert.deepEqual(shown.contributors[j], c.contributors);
    const out: [0 | 1, number][] = [];
    for (const k of shown.contributors[j]!) {
      const row = pairHex(p.both.resultRow(k));
      assert.equal(pairHex(p.shown.inputRow(k)), row);
      const sources = p.both.unionSources(k);
      assert.deepEqual(sources.map(([r, q]) => [r === "left" ? 0 : 1, q]), m.both[k]!.roles, `${p.name}: roles of both ${k}`);
      for (const [role, q] of sources) {
        const side = p.sides[role === "left" ? 0 : 1];
        const input = role === "left" ? p.both.inputRow(q) : p.both.rightRow(q);
        assert.equal(pairHex(input), row, `${p.name}: the exact row of ${role} ${q}`);
        assert.equal(q, 0, "each contributing port has its row at position 0");
        const kept = side.kept.links();
        assert.ok(kept.kind === "where");
        const seen = kept.kept[q]!;
        assert.equal(pairHex(side.kept.resultRow(q)), row, `${p.name}: the child's kept row`);
        assert.equal(pairHex(side.kept.inputRow(seen)), row, `${p.name}: the child's seen row`);
        out.push([role === "left" ? 0 : 1, seen]);
      }
    }
    return out;
  });
}

// ---------------------------------------------------------------------------------------------

describe("§43: Cite and its import by hand", () => {
  test("810 octets at the published pin, byte for byte the vector file; Pointed at §39's pin", () => {
    assert.deepEqual([unhex(CITE).length, sha(CITE)], CITE_PIN);
    assert.equal(CITE, CITE_FILE);
    assert.equal(POINTED_PIN, "df020ebc2def72e4ea820b383d086e678540f0cbd2840822a61ac7a08befae29");
  });
  test("the hand model: §43's table; the quotes row sorts last among witnesses and first among claims at (2,3)", () => {
    for (const [x, y, positions, contributors, claims] of TABLE) {
      const m = citeModel(x, y);
      assert.deepEqual(m.both.map((b) => b.row.position), positions, `(${x},${y})`);
      assert.deepEqual(m.both.map((b) => b.roles.map(([o]) => o)), contributors, `(${x},${y})`);
      assert.equal(m.claims.length, claims, `(${x},${y})`);
      assert.ok(m.both.every((b) => b.roles.every(([, q]) => q === 0)));
    }
    const m = citeModel(2, 3);
    assert.deepEqual(m.both.map((b) => b.row.role), ["uses", "quotes"]);
    assert.deepEqual(m.claims.map((c) => [c.role, c.contributors]), [["quotes", [1]], ["uses", [0]]]);
  });
});

describe("§43: the example, the 25 runs and the four levels at (0,0)", () => {
  test("(0,1): six items at the published sizes; the invocation and evaluation by hand; (0,0) equals §39's first example through Candidates", () => {
    const x = at(0, 1).items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    assert.equal(x.invocation, handInvocation({ x: 0, y: 1 }));
    assert.equal(x.evaluation, handEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [2, 4], "two requests, four authentications");
    const p39 = pointedRun({});
    const first = itemsOf(p39);
    assert.deepEqual([at(0, 0).items.answer, at(0, 0).items.candidates], [first.answer, first.candidates]);
    assert.equal(x.answer, first.answer, "at (0,1) only the Answer still agrees");
    assert.notEqual(x.candidates, first.candidates);
  });

  test("every column of the 25 runs concatenated without framing", () => {
    const all = PAIRS.map(([x, y]) => at(x, y).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((i) => i[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
  });

  test("each run: results against the hand model, all four arguments demanded, two entries; calculation and offline verification under its own question only", () => {
    for (const [x, y] of PAIRS) {
      const m = citeModel(x, y);
      const { items: i, run, p } = at(x, y);
      assert.equal(evaluationAuthentications(replayRecordEvaluation(p.r.record!)), 4);
      const results = [...runResults(run).map((r) => [r.label, pairHex(r.value)]), ["witnesses", pairHex(runPath(run).both.result)]];
      assert.deepEqual(results, [["claims", claimsHex(m)], ["witnesses", witnessesHex(m)]], `(${x},${y})`);
      assert.equal(i.invocation, handInvocation({ x, y }));
      assert.equal(i.evaluation, handEvaluation(i.invocation));
      const basis = arrayItems(i.basis);
      const args = argHexesOf({ x, y });
      assert.deepEqual(arrayItems(basis[6]!), args.map((h, n) => ar(int(n), h)), "every argument is demanded");
      assert.equal(arrayItems(basis[9]!).length, 2, "two request entries");
      assert.equal(basis[11], ar(ar("0e", ar(ar(tx("witnesses"), WITNESSES_T))), ar(payloadOf(witnessesHex(m)))));
      assert.equal(basis[10], ar(ar("0e", ar(ar(tx("claims"), CLAIMS_T))), ar(payloadOf(claimsHex(m)))));
      assert.equal(stage(i.basis, GRAPH), "pass");
      assert.equal(verifyCite(claimOfItems(i), { x, y }).r.ok, true, `(${x},${y})`);
    }
    assert.equal(verifyCite(claimOfItems(at(0, 1).items), { x: 1, y: 0 }).r.ok, false, "the swapped arguments are another question");
  });

  test("(0,0) at all four levels: Answer and Candidates runs are the projections; each Invocation verifies only at its own level", () => {
    const x = at(0, 0).items;
    for (const level of ["answer", "candidates"] as const) {
      const o = citeInputs({ x: 0, y: 0 });
      const r = runCalls(o.selection(), o.args(), ["claims"], ["witnesses"], level, false, null, o.table([]) as never, o.assignments as never, [], () => true);
      assert.ok(r.outcome.ok, level);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), x[level], level);
    }
    const claims = new Map<string, ReturnType<typeof claimOf>>();
    for (const level of ["answer", "candidates", "basis", "replay"]) {
      const inv = arrayItems(x.invocation);
      inv[8] = tx(level);
      const invocation = ar(...inv);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      claims.set(level, claimOf(ar(...ev), x.basis, invocation));
    }
    assert.equal(claims.get("replay")!.replay, x.replay);
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) {
        assert.equal(verifyCite(claim, { x: 0, y: 0, level: chosen as never }).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });
});

describe("§43: from each claim to the citations, on execution and after transport", () => {
  test("§43's examples: both paths from each claim through shown, both, each selected port, the kept row and the seen row; every decision on a miss", () => {
    const expected: Record<string, [0 | 1, number][][]> = {
      "0,0": [[[0, 0], [1, 0]]], "0,1": [[[0, 0], [1, 1]]], "1,0": [[[1, 0], [0, 1]]], "0,4": [[[0, 0]]], "4,0": [[[1, 0]]],
      "2,3": [[[0, 3]], [[1, 2]]], "4,4": [],
    };
    for (const [x, y] of TABLE) {
      const m = citeModel(x, y);
      const r = at(x, y);
      const run = followClaims(runPath(r.run), m);
      const calc = followClaims(calculationPath(calculated(r.items.basis, GRAPH)), m);
      assert.deepEqual(run, expected[`${x},${y}`], `run (${x},${y})`);
      assert.deepEqual(calc, run, `calculation (${x},${y})`);
    }
  });

  test("both component uses of each seen row: the entry, the response row, the receipt and observation proofs and a's body at the authored position", () => {
    for (const [x, y] of TABLE) {
      const m = citeModel(x, y);
      const { run, p } = at(x, y);
      const seq = runSequence(run);
      assert.equal(runInstances(run), 3);
      assert.deepEqual([runStepInstance(run, 0), runStepInstance(run, 1)], [runChild(run, 0, 0), runChild(run, 0, 1)], "one read step per child, in call order");
      // Two entries, L and R, each used once by each child: the second call reuses both.
      assert.equal(runEntries(run), 2);
      assert.deepEqual([0, 1].map((e) => [runEntry(run, e).name, runEntry(run, e).uses]), [["L", [[0, 0], [1, 0]]], ["R", [[0, 1], [1, 1]]]]);
      [m.one, m.two].forEach((seen, s) => {
        const read = runInstanceInstruction(run, runChild(run, 0, s), 0);
        assert.ok(read.executed && read.read !== null && read.read !== undefined);
        if (seen === null) return;
        const copies = contributorsAt(read.read, seen);
        assert.deepEqual(copies.map((c) => [c.demand, c.row]), [[0, seen], [1, seen]], "L then R, at the seen row of each response");
        for (const c of copies) {
          const demand = demandAt(sequenceStep(seq, s).demands, c.demand);
          assert.ok(demand.mode === "strict");
          const ev = rowEvidence(demand.response, c.row);
          assert.equal(hex(ev.ref), a);
          assert.equal(hex(ev.body), hex(BODY.a!));
          assert.equal(ev.position, m.both.find((b) => b.seen === seen)!.row.position, "the authored position");
          assert.equal(payloadOf(pairHex(read.value!)).includes(witnessRowHex(m.both.find((b) => b.seen === seen)!.row)), true);
          const entries = [0, 1].filter((e) => runEntry(run, e).uses.some(([t, d]) => t === s && d === c.demand));
          assert.equal(entries.length, 1);
          assert.equal(runEntry(run, entries[0]!).name, c.demand === 0 ? "L" : "R");
          const position = linkPosition(p.r.links!, entries[0]!);
          assert.equal(replayRecordEntry(p.r.record!, position).entry, entries[0]!);
          for (const role of ["observation", "receipt"] as const) {
            const auth = replayRecordProof(p.r.record!, position, 0, role, 0);
            const h = c.demand === 0 ? L0 : R0;
            const { o, z } = stipulated(qPtr(h, a), pointersAt(h, "a").resp);
            const body = role === "observation" ? o : z;
            const proof = evaluationAuthentication(replayRecordEvaluation(p.r.record!), auth);
            assert.equal(hex(proof.ref), sha(hex(body)), role);
            assert.equal(hex(proof.proof), hex(author(body)), role);
          }
        }
      });
    }
  });

  test("after transport each contributing copy reaches its own signed response, including under restrictions", () => {
    for (const { items } of [...TABLE.map(([x, y]) => at(x, y)), report({ x: 0, y: 0, restrictions: RESTRICTIONS })]) {
      const calc = calculated(items.basis, GRAPH);
      const path = calculationPath(calc);
      const basis = basisItem(items.basis);
      const ev = evaluationItem(items.evaluation);
      const { L, R } = storesOf();
      const received = transport([L, R], ["L", "R"], items.evaluation);
      assert.equal(evaluationAuthentications(ev), 4);
      const proofs = new Map<string, string>();
      for (let i = 0; i < 4; i++) {
        const auth = evaluationAuthentication(ev, i);
        proofs.set(hex(auth.ref), hex(auth.proof));
      }
      // Each strict response carries four rows, including those rejected by the child.
      for (const [r, side] of path.sides.entries()) {
        const read = calculationInstruction(calc, side.instance, 0);
        assert.ok(read.executed && read.operation === "read");
        assert.equal(read.read, r);
        const where = side.kept.links();
        assert.ok(where.kind === "where");
        // On a miss still follow the complete responses in the selected scope.
        const seen = where.kept[0] ?? 0;
        const copies = calculationContributors(calc, read.read, seen);
        assert.equal(copies.length, calculationRead(calc, read.read).width);
        for (const c of copies) {
          assert.equal(c.row, seen);
          const use = calculationUse(calc, c.use);
          assert.equal(use.read, r);
          const q = basisRequest(basis, use.entry);
          const request = evaluationRequest(ev, use.entry);
          assert.ok(q.name === "L" || q.name === "R");
          const h = q.name === "L" ? L0 : R0;
          const ask = qPtr(h, a);
          assert.equal(received.at[use.entry]!.q, ask);
          assert.deepEqual([request.name, request.index, request.strict, pairHex(request.key)], [q.name, "pointers", true, pairHex(q.key)]);
          const { resp } = pointersAt(h, "a");
          const held = received.held(use.entry);
          assert.equal(hex(held.response!), resp);
          assert.deepEqual(held.candidates.map(hex), [hex(BODY.a!)]);
          assert.ok(q.response.form === "rows");
          assert.equal(hex(q.response.commitment), sha(resp));
          assert.equal(pairHex(q.response.rows), pairHex(side.kept.input));
          assert.equal(arrayItems(payloadOf(pairHex(q.response.rows)))[c.row], payloadOf(pairHex(side.kept.inputRow(seen))));
          const { o, z } = stipulated(ask, resp);
          assert.deepEqual(request.authorities.map(t => [hex(t.issuer), hex(t.observer), hex(t.observation)]), [[K, J, sha(hex(o))]]);
          for (const body of [o, z]) {
            const ref = sha(hex(body));
            assert.deepEqual(received.bodies(ref)?.map(hex), [hex(body)]);
            assert.equal(proofs.get(ref), hex(author(body)));
          }
        }
      }
    }
  });

  test("after transport: four uses of the same two entries, L then R per read; the second read reuses both", () => {
    for (const [x, y] of TABLE) {
      const calc = calculated(at(x, y).items.basis, GRAPH);
      assert.equal(calculationReads(calc), 2);
      assert.equal(calculationUses(calc), 4);
      assert.deepEqual([0, 1, 2, 3].map((u) => [calculationUse(calc, u).read, calculationUse(calc, u).entry]), [[0, 0], [0, 1], [1, 0], [1, 1]]);
      for (let r = 0; r < 2; r += 1) {
        const read = calculationRead(calc, r);
        assert.deepEqual([read.instruction, read.index, read.rows, read.contributions, read.width], [0, "pointers", 4, 8, 2]);
        for (let i = 0; i < 4; i += 1) {
          const cs = calculationContributors(calc, r, i);
          assert.deepEqual(cs.map((c) => [c.row, calculationQuestion(calc, calculationUse(calc, c.use).entry).name]), [[i, "L"], [i, "R"]]);
        }
      }
    }
  });

  test("call identities: two entries under the root, distinct even at x = y; each child's arguments; two store callbacks, then reuse", () => {
    for (const [x, y] of [[0, 0], [0, 1], [4, 4]] as const) {
      const o = citeInputs({ x, y });
      const log: unknown[] = [];
      const r = runCalls(o.selection(), o.args(), ["claims"], ["witnesses"], "replay", false, null, o.table(log) as never, o.assignments as never, [], () => true);
      assert.ok(r.outcome.ok);
      const t = r.diagnostic!;
      assert.equal(traceEntries(t), 2);
      const root = sha(at(x, y).items.invocation);
      const args = argHexesOf({ x, y });
      const items = [0, 1].map((k) => callHex(root, k, [args[0]!, args[1]!, args[2 + k]!].map((h) => valuePairHex(valueOf(h)))));
      for (let i = 0; i < 2; i += 1) {
        assert.deepEqual(traceEntry(t, i), { parent: null, instruction: i, path: [i], length: unhex(items[i]!).length });
        assert.equal(hex(traceBytes(t, i)), items[i]);
        assert.equal(hex(traceDigest(t, i)), sha(items[i]!));
        assert.equal(traceInstance(t, i), i + 1);
      }
      assert.notEqual(hex(traceDigest(t, 0)), hex(traceDigest(t, 1)), `(${x},${y})`);
      const answers = (log as { kind: string; arg: string }[]).filter((c) => c.kind === "answer");
      assert.equal(answers.length, 2, "one answer callback per store; the second call reuses both entries");
      assert.ok(answers.every((c) => c.arg.includes(bs(a))));
    }
  });
});

describe("§43: substitution, the changed witness, the restrictions, swapped Bases and withheld R", () => {
  test("(4,0)'s Basis under (0,4): both results agree; calculation follows two instead of one; verification fails", () => {
    const x04 = at(0, 4).items;
    const b40 = at(4, 0).items.basis;
    assert.deepEqual([at(4, 0).items.answer, at(4, 0).items.candidates], [x04.answer, x04.candidates]);
    const p = calculationPath(calculated(b40, GRAPH));
    assert.deepEqual(p.both.unionSources(0), [["right", 0]]);
    assert.deepEqual(calculationPath(calculated(x04.basis, GRAPH)).both.unionSources(0), [["left", 0]]);
    const claim = claimOf(x04.evaluation, b40, x04.invocation);
    assert.equal(claim.replay, handReplay(x04.evaluation, b40));
    assert.equal(verifyCite(claim, { x: 0, y: 4 }).r.ok, false);
  });

  test("(0,1) with the second candidate witness dropped: calculation and verification fail", () => {
    const x = at(0, 1).items;
    const top = arrayItems(x.basis);
    const [type, record] = arrayItems(top[11]!);
    const [rows] = arrayItems(record!);
    const kept = arrayItems(rows!);
    assert.equal(kept.length, 2);
    top[11] = ar(type!, ar(ar(kept[0]!)));
    const edited = ar(...top);
    assert.equal(stage(edited, GRAPH), "fail");
    assert.equal(verifyCite(claimOf(x.evaluation, edited, x.invocation), { x: 0, y: 1 }).r.ok, false);
  });

  const restricted = () => report({ x: 0, y: 0, restrictions: RESTRICTIONS });
  test("(0,0) restricted: the published items; the restrictions item in Invocation and Basis; two uses, the first role to L and the second to R", () => {
    const x = restricted().items;
    for (const k of Object.keys(RESTRICTED) as (keyof typeof RESTRICTED)[]) assert.deepEqual(sized(x[k]), RESTRICTED[k], k);
    assert.deepEqual([x.answer, x.candidates], [at(0, 0).items.answer, at(0, 0).items.candidates]);
    const item = ar(...RESTRICTIONS.map(restriction));
    assert.equal(clean(item), clean(ar(ar(ar(int(0)), int(0), ar(ar(int(0)))), ar(ar(int(1)), int(0), ar(ar(int(1)))))));
    assert.equal(arrayItems(x.invocation)[12], item);
    assert.equal(arrayItems(x.basis)[8], item);
    assert.equal(x.invocation, handInvocation({ x: 0, y: 0, restrictions: RESTRICTIONS }));
    assert.equal(x.evaluation, handEvaluation(x.invocation));
    const run = restricted().run;
    assert.equal(runEntries(run), 2);
    assert.deepEqual([0, 1].map((e) => [runEntry(run, e).name, runEntry(run, e).uses]), [["L", [[0, 0]]], ["R", [[1, 0]]]]);
    const calc = calculated(x.basis, GRAPH);
    assert.equal(calculationUses(calc), 2);
    for (const p of [runPath(run), calculationPath(calc)]) assert.deepEqual(followClaims(p, citeModel(0, 0)), [[[0, 0], [1, 0]]], p.name);
    assert.deepEqual([0, 1].map((r) => calculationContributors(calc, r, 0).map((c) => calculationQuestion(calc, calculationUse(calc, c.use).entry).name)), [["L"], ["R"]]);
    assert.equal(verifyCite(claimOfItems(x), { x: 0, y: 0, restrictions: RESTRICTIONS }).r.ok, true);
  });

  test("the swapped Bases: calculation follows the received restrictions (two uses or four, the same two entries); verification fails both ways", () => {
    const plain = at(0, 0).items;
    const narrow = restricted().items;
    for (const [base, basis, uses, o] of [
      [plain, narrow.basis, 2, { x: 0, y: 0 }], [narrow, plain.basis, 4, { x: 0, y: 0, restrictions: RESTRICTIONS }],
    ] as const) {
      const meter = new CalculationWork();
      const calc = calculated(basis, GRAPH, meter);
      assert.equal(calculationUses(calc), uses);
      const names = [0, 1].map(r => calculationContributors(calc, r, 0).map(c => calculationQuestion(calc, calculationUse(calc, c.use).entry).name));
      assert.deepEqual(names, uses === 2 ? [["L"], ["R"]] : [["L", "R"], ["L", "R"]]);
      assert.equal(arrayItems(basis)[9], arrayItems(plain.basis)[9], "the same two request entries");
      const claim = claimOf(base.evaluation, basis, base.invocation);
      assert.equal(claim.replay, handReplay(base.evaluation, basis));
      assert.equal(verifyCite(claim, o).r.ok, false);
    }
  });

  const withheldR: Vary = (s) => {
    const answer = pointersAt(R0, "a");
    withhold(s.R!, qPtr(R0, a), answer.resp, answer.bodies);
  };
  test("R withheld on each binding: verification fails; a fresh run is incomplete at the first read that needs R", () => {
    assert.equal(pointersAt(L0, "a").resp, pointersAt(R0, "a").resp, "equal row digests");
    assert.equal(verifyCite(claimOfItems(restricted().items), { x: 0, y: 0, restrictions: RESTRICTIONS, vary: withheldR }).r.ok, false);
    assert.equal(refusal(citeRun({ x: 0, y: 0, restrictions: RESTRICTIONS, vary: withheldR }).r.outcome), `incomplete [["instructions",1],["instructions",0]]`);
    assert.equal(verifyCite(claimOfItems(at(0, 0).items), { x: 0, y: 0, vary: withheldR }).r.ok, false);
    assert.equal(refusal(citeRun({ x: 0, y: 0, vary: withheldR }).r.outcome), `incomplete [["instructions",0],["instructions",0]]`);
    // Pointed alone has the same first refusal site under the import prefix's absence.
    assert.equal(refusal(pointedRun({ vary: withheldR }).r.outcome), `incomplete [["instructions",0]]`);
  });
});
