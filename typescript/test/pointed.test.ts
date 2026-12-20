// Slice 3.57 (docs/alg2/3-57-occurrences.md), evidence 2: Pointed of vectors/alg2/replay.md §39 and
// its conjunction control on the two stores of §22, rebuilt byte for byte; the nine questions, their
// six columns, the example and level table; offline verification with both stores closed; every
// witness followed to its exact seen position, both component entries, their observations and the
// body evidence, on execution and after transport; each predicate decision and both operands derived
// from the linked Pointer and the arguments; the substitution, the candidate change, the missing
// demands and withheld deliveries; and the reversed slot. Every expected figure is derived before the
// witness runs: the programs by the hand encoder of ./pointed-fixture.ts, every row and decision by
// its hand model, the invocation, evaluation and Replay by hand, and the remaining items from §39's
// published digests.
//
// Positions 0 and 1 of a carry the same role, target and context. Which one did the reader select?
// The witness says: the kept seen row carries its authored position, and both stores' copies lead to
// the same body at that position. The claim alone, (uses, Ref(f)), is the same for both.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  CalculationWork, calculationArgument, calculationContributors, calculationInstruction, calculationQuestion, calculationRead, calculationUse, type BasisCalculation,
} from "../src/calculation.ts";
import { runArgument, runEntries, runEntry, runInstruction, runResults, runSequence, type ProgramRun } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import { replayRecordEntry, replayRecordProof } from "../src/retain.ts";
import { contributorsAt } from "../src/strict.ts";
import { demandAt } from "../src/demands.ts";
import { sequenceStep } from "../src/sequence.ts";
import { rowEvidence } from "../src/response.ts";
import { checkExpression, encodeValuePair, runExpression, type CheckedExpression, type OperationRun, type Value, type ValueType } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, valueOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { BODY, L0, pointersAt, qPtr, R0, withhold, type Vary } from "./rows-fixture.ts";
import {
  a, ar, argHexes, bs, clean, f, K, claimOfItems, claimsHex, column, CONJUNCTION_PIN, CONJUNCTION_PROGRAM, handEvaluation, handInvocation, handReplay, hex, int,
  itemsOf, label, POINTED, POINTED_FILE, POINTED_PIN, pointedModel, pointedRun, QUESTIONS, rightOf, seenRows, sha, sized, tx, unhex, verifyPointed,
  witnessesHex, witnessRowHex, CLAIMS_T, WITNESSES_T, type Items6, type PointedRun, type Question,
} from "./pointed-fixture.ts";

const EXAMPLE = {
  answer: [114, "db6ed9d4088df1c703c117925c3d369348646db1132456d4da4f8f6ffd10ec87"],
  candidates: [325, "57999f74725b8671629b2d89f4059b856ae7916820a8fbd43878c9d6720f870f"],
  invocation: [201, "907be94d89441daed4cbf30c8a66ac1da45ebe16fb2f15914ef1e23376049fd6"],
  evaluation: [1086, "97c04805f6c232dbbd5d1a7b10633def0eec8687a5248b6e184181684020a7b1"],
  basis: [1745, "ce9df466165465a4d6cd2f45455e2353d518bd3633eb0f15f2a9526e73fdc0d7"],
  replay: [98, "ade83ebbc89f45891f6c7d958224bf122f288b82d74a02566a4acd2fbac23aee"],
} as const;
const COLUMNS = {
  answer: [4, 819, "d987241b74cea19a7fb54fa80d28278aa135981c2d350f462f12e8eb8ed18366"],
  candidates: [5, 2143, "d35a4d3d9fad7e7825d6a41d7a92e30720702c827c13f22bbd34a1591b2de694"],
  invocation: [9, 1819, "e6266c066b0bd55e08dc0fb6d55eb3cea9edb92d99dda324deb509e201307f8d"],
  evaluation: [9, 9774, "627f227496bda303276bedeba578c1bc828c8de11280c83af7f8d4bb99d2d5b2"],
  basis: [9, 14933, "ad2c5fb4c4e3d21af552aa65527c71b790eabc5f620e4181370ac3c198d5bb30"],
  replay: [9, 882, "2678e15520a861caf54acec1ff30678cd752706f3f641f2d0f7e783f4cb719ca"],
} as const;
const LEVELS = {
  answer: [201, "4e9998d73d4dc624b88338a171032b2ab5a49d96fd3717d04e4b346905eff41c", "131443a58fdf775538c50ee247338cb26ed143defd01e7aa379eb0a4c18158f3"],
  candidates: [205, "42aa44ac0e9a1ff5810153bbacecbb5107b534c3a5c98fccea8043640495aab7", "9e4cc8ae9fc197de20526eea7c4cfe3c806fa0adb5b27983b12009faa1d0334b"],
  basis: [200, "644a6c4ea3391e7d6a26956aba682bb3b34467b41726d69e3d10c3d74e4723e7", "c2d7c2eb798c4ca40a347c795261341be5e5467836f738d5845860f8e59894d3"],
  replay: [201, "907be94d89441daed4cbf30c8a66ac1da45ebe16fb2f15914ef1e23376049fd6", "ade83ebbc89f45891f6c7d958224bf122f288b82d74a02566a4acd2fbac23aee"],
} as const;
type Level = keyof typeof LEVELS;
/** §39's table: the seen position kept, per question. */
const KEPT: readonly (number | null)[] = [0, 1, 3, 2, null, null, null, null, null];

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;
const key = (o: PointedRun) => JSON.stringify({ ...o, question: o.question === undefined ? undefined : label(o.question), vary: o.vary === undefined ? undefined : String(o.vary) });
const cache = new Map<string, { items: Items6; run: ProgramRun; p: ReturnType<typeof pointedRun> }>();
function report(o: PointedRun = {}) {
  const k = key(o);
  if (!cache.has(k)) {
    const p = pointedRun(o);
    assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
    cache.set(k, { items: itemsOf(p), run: p.r.outcome.run, p });
  }
  return cache.get(k)!;
}
const GRAPH = graphOf(POINTED, []);
const CONJUNCTION_GRAPH = graphOf(CONJUNCTION_PROGRAM, []);

// ---------------------------------------------------------------------------------------------
// One path: seen, kept and shown

interface Path { readonly name: string; readonly kept: OperationRun; readonly shown: OperationRun }
function runPath(run: ProgramRun): Path {
  const op = (k: number) => {
    const x = runInstruction(run, k);
    assert.ok(x.executed && x.operation !== null);
    return x.operation;
  };
  return { name: "run", kept: op(1), shown: op(2) };
}
function calculationPath(calc: BasisCalculation): Path {
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed && "run" in x && x.operation !== "values" && x.operation !== "summarize");
    return x.run as OperationRun;
  };
  return { name: "calculation", kept: op(1), shown: op(2) };
}

// The two operands of the predicate, checked separately on the same row type and declarations.
const REF_T: ValueType = { kind: "ref" };
const NUM_T: ValueType = { kind: "number" };
const ROW_T: ValueType = {
  kind: "record",
  fields: [["key", { kind: "record", fields: [["ref", REF_T]] }], ["value", {
    kind: "record",
    fields: [["context", { kind: "option", of: { kind: "text" } }], ["position", NUM_T], ["ref", REF_T], ["role", { kind: "text" }], ["target", { kind: "target" }]],
  }]],
};
const DECLS = [["who", "value", REF_T], ["at", "value", NUM_T]] as const;
const operand = (syntax: unknown): CheckedExpression => {
  const r = checkExpression(syntax, ROW_T, DECLS as never);
  assert.ok(r.ok);
  return r.expression;
};
const v2 = (n: string) => ["field", ["field", ["row"], "value"], n];
const LEFT = operand(["occurrence", v2("ref"), v2("position")]);
const RIGHT = operand(["occurrence", ["param", "who"], ["param", "at"]]);
const optOccHex = (x: readonly [string, bigint] | null) => ar(ar("0b", "09"), x === null ? ar() : ar(ar(bs(x[0]), int(x[1]))));

/**
 * Every predicate decision with both operands: the left from the linked Pointer row, the right from
 * the bound arguments, each compared with the hand value, and the decision with their equality.
 */
function decisionsOf(p: Path, x: Question, args: readonly [Value, Value]): boolean[] {
  const m = pointedModel(x);
  const kept = p.kept.links();
  assert.ok(kept.kind === "where");
  const out: boolean[] = [];
  for (let i = 0; i < p.kept.inputSize; i += 1) {
    const row = p.kept.inputRow(i);
    assert.equal(payloadOf(enc(row)), witnessRowHex(m.seen[i]!), `${p.name}: seen ${i}`);
    const bindings = [["who", args[0]], ["at", args[1]]] as const;
    const left = runExpression(LEFT, row, bindings as never);
    const right = runExpression(RIGHT, row, bindings as never);
    assert.ok(left.ok && right.ok);
    assert.equal(enc(left.value), optOccHex([a, BigInt(m.seen[i]!.position)]), `${p.name}: left ${i}`);
    assert.equal(enc(right.value), optOccHex(rightOf(x)), `${p.name}: right ${i}`);
    out.push(enc(left.value) === enc(right.value));
  }
  assert.deepEqual(kept.decisions, out, `${p.name}: each decision is the equality of its operands`);
  assert.deepEqual(out, m.decisions);
  return out;
}

// ---------------------------------------------------------------------------------------------

describe("§39: Pointed and its conjunction control by hand", () => {
  test("510 octets at the published pin, byte for byte the vector file; the control has 495 octets at its pin", () => {
    assert.deepEqual([unhex(POINTED).length, sha(POINTED)], POINTED_PIN);
    assert.equal(POINTED, POINTED_FILE);
    assert.deepEqual([unhex(CONJUNCTION_PROGRAM).length, sha(CONJUNCTION_PROGRAM)], CONJUNCTION_PIN);
  });
  test("the hand model: seen holds authored 0, 1, 3, 2; the kept seen positions and claims of §39's table", () => {
    assert.deepEqual(seenRows().map((r) => r.position), [0, 1, 3, 2]);
    QUESTIONS.forEach((x, n) => {
      const m = pointedModel(x);
      assert.deepEqual(m.kept, KEPT[n] === null ? [] : [KEPT[n]], label(x));
    });
    const roles = QUESTIONS.slice(0, 4).map((x) => pointedModel(x).claims.map((c) => [c.role, c.target]));
    const refF = ar("06", bs(f));
    assert.deepEqual(roles[0], [["uses", refF]]);
    assert.deepEqual(roles[1], roles[0], "positions 0 and 1 give the same claim");
    assert.deepEqual(roles[2], [["quotes", refF]]);
    assert.deepEqual(roles[3], [["uses", ar("09", bs(f), "00")]]);
  });
});

describe("§39: the example and its level table", () => {
  test("who = a, at = 0: six items at the published sizes; the invocation, evaluation and Replay by hand; two entries, four authentications", () => {
    const x = report().items;
    for (const k of Object.keys(EXAMPLE) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), EXAMPLE[k], k);
    assert.equal(x.invocation, handInvocation());
    assert.equal(x.evaluation, handEvaluation(x.invocation));
    assert.equal(x.replay, handReplay(x.evaluation, x.basis));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [2, 4]);
  });

  test("each level's Invocation and Replay on the same Basis; each verifies offline at its own level only, with both stores closed", () => {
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
      for (const chosen of claims.keys()) assert.equal(verifyPointed(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
    }
  });
});

describe("§39: the nine questions", () => {
  test("every column concatenated without framing: distinct counts, octets and digests", () => {
    const all = QUESTIONS.map((question) => report({ question }).items);
    for (const k of ["answer", "candidates", "invocation", "evaluation", "basis", "replay"] as const) {
      const [octets, distinct, digest] = column(all.map((x) => x[k]));
      assert.deepEqual([distinct, octets, digest], COLUMNS[k], k);
    }
  });

  test("each question: actual results against the hand rows, invocation and evaluation by hand, both arguments in the Basis, only pointers(a) asked", () => {
    for (const question of QUESTIONS) {
      const m = pointedModel(question);
      const { items: x, run, p } = report({ question });
      const results = [...runResults(run).map((r) => [r.label, enc(r.value)]), ["witnesses", enc(runPath(run).kept.result)]];
      assert.deepEqual(results, [["claims", claimsHex(m)], ["witnesses", witnessesHex(m)]], label(question));
      assert.equal(x.invocation, handInvocation({ question }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.replay, handReplay(x.evaluation, x.basis));
      const basis = arrayItems(x.basis);
      const [keys, who, at] = argHexes(question);
      assert.deepEqual(arrayItems(basis[6]!), [ar("00", keys!), ar("01", who!), ar("02", at!)], "every argument is demanded");
      assert.equal(arrayItems(basis[9]!).length, 2, "two request entries");
      assert.equal(basis[10], ar(ar("0e", ar(ar(tx("claims"), CLAIMS_T))), ar(payloadOf(claimsHex(m)))));
      assert.equal(basis[11], ar(ar("0e", ar(ar(tx("witnesses"), WITNESSES_T))), ar(payloadOf(witnessesHex(m)))));
      // No read of f: the only questions are pointers(a) at L and R.
      const asked = new Set((p.log as { kind: string; arg: string }[]).filter((c) => c.kind === "answer").map((c) => c.arg));
      assert.equal(asked.size, 2);
      for (const q of asked) assert.ok(q.includes(bs(a)) && !q.includes(f), label(question));
    }
  });

  test("each question calculates from the transported Basis and verifies offline with both stores closed, at its own question only", () => {
    for (const question of QUESTIONS) {
      const { items: x } = report({ question });
      assert.equal(stage(x.basis, GRAPH), "pass");
      assert.equal(verifyPointed(claimOfItems(x), { question }).r.ok, true, label(question));
    }
    assert.equal(verifyPointed(claimOfItems(report().items), { question: QUESTIONS[1]! }).r.ok, false, "at 1 is another question");
  });

  test("the four decisions and both operands of each question, from the linked Pointer and arguments, on execution and after transport", () => {
    for (const question of QUESTIONS) {
      const { items: x, run } = report({ question });
      const runArgs = [runArgument(run, 1), runArgument(run, 2)] as const;
      assert.deepEqual(runArgs.map(enc), [argHexes(question)[1], argHexes(question)[2]]);
      const a1 = decisionsOf(runPath(run), question, runArgs);
      const calc = calculated(x.basis, GRAPH);
      const c = [calculationArgumentOf(calc, 1), calculationArgumentOf(calc, 2)] as const;
      assert.deepEqual(c.map(enc), [argHexes(question)[1], argHexes(question)[2]]);
      assert.deepEqual(decisionsOf(calculationPath(calc), question, c), a1);
    }
  });
});

function calculationArgumentOf(calc: BasisCalculation, p: number): Value {
  const v = calculationArgument(calc, 0, p);
  assert.ok(v.present);
  return v.value;
}

describe("§39: witnesses to the seen position, both entries, observations and body evidence", () => {
  test("on execution: each kept row has two copies, L then R, at the same row of each response; each leads to its entry, its two proofs and a's body at the authored position", () => {
    for (const [n, question] of QUESTIONS.entries()) {
      const seen = KEPT[n];
      if (seen === null || seen === undefined) continue;
      const m = pointedModel(question);
      const { run, p } = report({ question });
      const read = runInstruction(run, 0);
      assert.ok(read.executed && read.read !== null);
      const kept = runPath(run).kept.links();
      assert.ok(kept.kind === "where");
      assert.deepEqual(kept.kept, [seen]);
      const copies = contributorsAt(read.read, seen);
      assert.deepEqual(copies.map((c) => c.demand), [0, 1], "L, then R");
      const seq = runSequence(run);
      for (const c of copies) {
        assert.equal(c.row, seen, "each store answers in Pointer order");
        const demand = demandAt(sequenceStep(seq, 0).demands, c.demand);
        assert.ok(demand.mode === "strict");
        const ev = rowEvidence(demand.response, c.row);
        assert.equal(hex(ev.ref), a);
        assert.equal(hex(ev.body), hex(BODY.a!));
        assert.equal(ev.position, m.seen[seen]!.position, "the authored position");
        // The entry of this demand, its request position and the two proofs.
        const entries = Array.from({ length: runEntries(run) }, (_, e) => e).filter((e) => runEntry(run, e).uses.some(([t, d]) => t === 0 && d === c.demand));
        assert.equal(entries.length, 1);
        const e = entries[0]!;
        assert.equal(runEntry(run, e).name, c.demand === 0 ? "L" : "R");
        const position = linkPosition(p.r.links!, e);
        assert.equal(replayRecordEntry(p.r.record!, position).entry, e);
        for (const role of ["observation", "receipt"] as const) {
          const auth = replayRecordProof(p.r.record!, position, 0, role, 0);
          assert.ok(auth >= 0 && auth < 4);
        }
      }
      // Start at the claim: shown row 0 has the one kept contributor 0, which is the seen row itself.
      const shown = runPath(run).shown.links();
      assert.ok(shown.kind === "project");
      assert.deepEqual(shown.contributors, [[0]]);
      assert.equal(payloadOf(enc(runPath(run).shown.resultRow(0))), ar(tx(m.seen[seen]!.role), m.seen[seen]!.target));
      assert.equal(enc(runPath(run).shown.inputRow(0)), enc(runPath(run).kept.resultRow(0)));
      assert.equal(payloadOf(enc(runPath(run).kept.resultRow(0))), witnessRowHex(m.seen[seen]!));
    }
  });

  test("after transport: the same two uses, entries L and R of pointers({ref a}) with K's spoken coverage, and the same witness rows", () => {
    for (const [n, question] of QUESTIONS.entries()) {
      const seen = KEPT[n];
      const { items: x } = report({ question });
      const calc = calculated(x.basis, GRAPH);
      const read = calculationRead(calc, 0);
      assert.deepEqual([read.index, read.rows, read.contributions, read.width], ["pointers", 4, 8, 2]);
      for (let i = 0; i < 4; i += 1) {
        const cs = calculationContributors(calc, 0, i);
        assert.deepEqual(cs.map((c) => c.row), [i, i]);
        assert.deepEqual(cs.map((c) => calculationQuestion(calc, calculationUse(calc, c.use).entry).name), ["L", "R"]);
        for (const c of cs) {
          const qn = calculationQuestion(calc, calculationUse(calc, c.use).entry);
          assert.equal(qn.index, "pointers");
          assert.equal(enc(qn.key), ar(ar("0e", ar(ar(tx("ref"), "06"))), ar(bs(a))));
          assert.deepEqual(qn.issuers.map((k) => [hex(k.key), k.spoke]), [[clean(K), true]]);
        }
      }
      const kept = calculationPath(calc).kept.links();
      assert.ok(kept.kind === "where");
      assert.deepEqual(kept.kept, seen === null || seen === undefined ? [] : [seen]);
      if (seen !== null && seen !== undefined) {
        assert.equal(payloadOf(enc(calculationPath(calc).kept.resultRow(0))), witnessRowHex(pointedModel(question).seen[seen]!));
      }
    }
  });
});

describe("§39: substitutions, edits, missing demands and withheld deliveries", () => {
  const x = () => report().items;
  test("the second Basis under the first invocation and evaluation: calculation keeps position 1 with the same Answer; verification fails", () => {
    const b1 = report({ question: QUESTIONS[1]! }).items.basis;
    const calc = calculated(b1, GRAPH);
    const kept = calculationPath(calc).kept.links();
    assert.ok(kept.kind === "where");
    assert.deepEqual(kept.kept, [1]);
    assert.equal(enc(calculationPath(calc).shown.result), enc(runPath(report().run).shown.result), "the same claims");
    assert.equal(report({ question: QUESTIONS[1]! }).items.answer, x().answer);
    const claim = claimOf(x().evaluation, b1, x().invocation);
    assert.equal(claim.replay, handReplay(x().evaluation, b1));
    assert.equal(verifyPointed(claim).r.ok, false);
  });

  test("the candidate Pointer changed from position 0 to 1 with the argument at 0: calculation and verification fail", () => {
    const top = arrayItems(x().basis);
    const m = pointedModel(QUESTIONS[0]!);
    const before = witnessRowHex(m.seen[0]!);
    const after = witnessRowHex(m.seen[1]!);
    assert.ok(top[11]!.includes(before));
    top[11] = top[11]!.replace(before, after);
    const edited = ar(...top);
    assert.notEqual(edited, x().basis);
    assert.equal(stage(edited, GRAPH), "fail");
    assert.equal(verifyPointed(claimOf(x().evaluation, edited, x().invocation)).r.ok, false);
  });

  for (const n of [4, 5] as const) {
    const question = QUESTIONS[n]!;
    test(`${label(question)}: omitting either demand entry defeats calculation at the read and fails verification`, () => {
      const base = report({ question }).items;
      const top = arrayItems(base.basis);
      const entries = arrayItems(top[9]!);
      assert.equal(entries.length, 2);
      for (let k = 0; k < 2; k += 1) {
        const t = [...top];
        t[9] = ar(...entries.filter((_, i) => i !== k));
        // All root arguments and slots still bind. The strict read cannot find the omitted triple.
        const edited = ar(...t);
        const meter = new CalculationWork();
        assert.equal(stage(edited, GRAPH, meter), "fail", `without entry ${k}`);
        // L is asked first. A missing R is reached only after finding L.
        assert.deepEqual([meter.reads, meter.lookups, meter.misses, meter.unions], [1, k + 1, 1, 0]);
        assert.equal(meter.expression.executed, 0, "the predicate never ran");
        assert.equal(verifyPointed(claimOf(base.evaluation, edited, base.invocation), { question }).r.ok, false);
      }
    });

    // Each receipt commits to the same rows. Neither store can supply the other's delivery.
    for (const [name, holding] of [["L", L0], ["R", R0]] as const) {
      const vary: Vary = (s) => {
        const answer = pointersAt(holding, "a");
        withhold(s[name]!, qPtr(holding, a), answer.resp, answer.bodies);
      };
      test(`${label(question)}: withholding ${name} defeats verification despite equal row digests`, () => {
        const base = report({ question }).items;
        assert.equal(pointersAt(L0, "a").resp, pointersAt(R0, "a").resp);
        assert.equal(verifyPointed(claimOfItems(base), { question, vary }).r.ok, false);
      });
      test(`${label(question)}: withholding ${name} makes a fresh run incomplete at instructions[0]`, () => {
        const fresh = pointedRun({ question, vary });
        assert.equal(refusal(fresh.r.outcome), `incomplete [["instructions",0]]`);
      });
    }
  }
});

describe("§39: the reversed slot and the conjunction control", () => {
  test("u = (R,L): the copy order reverses; claims and witnesses stay fixed for all nine questions", () => {
    for (const question of QUESTIONS) {
      const lr = report({ question });
      const rl = report({ question, S: "RL" });
      assert.equal(rl.items.answer, lr.items.answer, label(question));
      assert.equal(rl.items.candidates, lr.items.candidates, label(question));
      const calc = calculated(rl.items.basis, GRAPH);
      for (let i = 0; i < 4; i += 1) {
        assert.deepEqual(calculationContributors(calc, 0, i).map((c) => calculationQuestion(calc, calculationUse(calc, c.use).entry).name), ["R", "L"]);
      }
      const read = runInstruction(rl.run, 0);
      assert.ok(read.executed && read.read !== null);
      const names = contributorsAt(read.read, 0).map((c) => {
        const entries = Array.from({ length: runEntries(rl.run) }, (_, e) => e).filter((e) => runEntry(rl.run, e).uses.some(([t, d]) => t === 0 && d === c.demand));
        return runEntry(rl.run, entries[0]!).name;
      });
      assert.deepEqual(names, ["R", "L"]);
    }
  });

  test("the conjunction: all nine Answer and Candidates pairs fixed; the changed pin distinguishes every invocation and Basis", () => {
    for (const question of QUESTIONS) {
      const base = report({ question }).items;
      const conj = report({ question, program: CONJUNCTION_PROGRAM }).items;
      assert.equal(conj.answer, base.answer, label(question));
      assert.equal(conj.candidates, base.candidates, label(question));
      assert.notEqual(conj.invocation, base.invocation);
      assert.notEqual(conj.basis, base.basis);
      assert.equal(conj.invocation, handInvocation({ question, program: CONJUNCTION_PROGRAM }));
      assert.equal(stage(conj.basis, CONJUNCTION_GRAPH), "pass");
      assert.equal(verifyPointed(claimOfItems(conj), { question, program: CONJUNCTION_PROGRAM }).r.ok, true);
    }
  });
});
