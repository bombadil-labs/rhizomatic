// Slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 1: Prefer of vectors/alg2/replay.md §24.
// Every board, choice, group, order, winner and list producer below comes from the hand model of
// ./prefer-fixture.ts, written from the §24 table before any witness call; the six concatenations,
// the level table and the position stream are the published figures. Each run is inspected on
// execution and again on the calculation of its own Basis after the items travel as bytes, and
// each report verifies offline with no store at all.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/calls.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { calculationArgument, calculationInstruction } from "../src/calculation.ts";
import { runInstruction, runResults, runCandidate, type ProgramGraph } from "../src/program.ts";
import type { SummaryRun } from "../src/value.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  ar, argsOf, bs, claimOfItems, enc, hex, itemsOf, keyP, model, num, offerP, OFFERS, PREFER, PREFER_BYTES, PREFER_FILE, PREFER_OCTETS,
  PREFER_PIN, preferRun, REFS, sha, sized, tx, verifyPrefer, type Items6, type Model, type Pref, type PreferRun, type Req,
} from "./prefer-fixture.ts";

const CONCATENATIONS = {
  answer: [7, 8004, "d5ff9b40f97750b09691e22ec17bf19721420d570fb0428444fe46c535bceb90"],
  candidates: [30, 48648, "c1ed83006246c9707045aa1710532a7908406f379ceb6bfe4e26358dfe304a3c"],
  invocation: [72, 30168, "5eb0f05d0c520d799b719a2364392f33045b86bd06d4cb4d7aaf2b0a3f30e104"],
  evaluation: [72, 5472, "a74de7d814137213a0f13b8f46a3902616f45993c68c153a8d8728c38a46a553"],
  basis: [72, 75072, "d9a9c74c7ef95e8e3c1097ab0d0c9acd0577b59e4d4745e1c4c6944aed6be34b"],
  replay: [72, 7056, "ffffa7beda92bdee02881336347effbc9f3d66ce8b2d9218c4b3a4e91cff967c"],
} as const;
const T_ITEMS = {
  answer: [115, "1d3a8dd0fc627cebf9d6405a725c789593a35c9d9982c1f4e44f7ad15e86b249"],
  candidates: [995, "85ae04275f2762d3448f14a54582d0f349230e2d151c53de8ee9526a41c59d75"],
  invocation: [600, "a648d9eb41be5cefc92840b024c10f48ecba02012447686a9e24c1708333f39f"],
  evaluation: [76, "1717cf0eefb01c2619e075be09444b3ffaeb6ec28f874d5d7a36e57b02e497a5"],
  basis: [1543, "1da11422443117cb32a455d3291f60329a452a661c459dae8e2f97bc68ded884"],
  replay: [98, "05e2f436eb881bbac5b5026a24b69dde611584099e42f98826f47698f89b903e"],
} as const;
const LEVELS = {
  answer: ["f03f327c3886ebff46e74ac10b125507cfe0d0d55d586680505a1f44590da47e", "becdeb688028f77fc7b3efba0121cb804837748584c9556c8476741aff98308c"],
  candidates: ["aa6f928d49bda5e6af5c96e372a58be5e481846847897c343f233ac985037157", "087841e97a48b1d8493349c51d779b329f90dc3b4c2d12f61a8af5f21b3cb277"],
  basis: ["149d6df7c214f9d91fb06847510787a9ea38c771d7ec8aceba10478c3fc5ed02", "62be8f3e1f46069bf693f372e80950ed332db93169979f4f2078c0701b251ec6"],
  replay: ["a648d9eb41be5cefc92840b024c10f48ecba02012447686a9e24c1708333f39f", "05e2f436eb881bbac5b5026a24b69dde611584099e42f98826f47698f89b903e"],
} as const;
type Level = keyof typeof LEVELS;
const STREAM = [288, "4ff9e76b0c9c5aaea891111ae675fefc77764c7c1af207c67264a3b94e21508e"] as const;

/** §24's run order: requests {}, {t}, {t,z}; masks 0–7; K, L, J. */
const RUNS: PreferRun[] = [];
for (const requests of [[], ["t"], ["t", "z"]] as Req[][]) {
  for (let mask = 0; mask < 8; mask += 1) for (const pref of ["K", "L", "J"] as Pref[]) RUNS.push({ requests, mask, pref });
}
const FINAL: PreferRun = { requests: ["t"], mask: 7, pref: "K" };
let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(PREFER, []));

/** Check one SummaryRun (execution or calculation) against the model: groups, orders, winners, list and collect producers. */
function inspect(run: SummaryRun, m: Model, what: string) {
  assert.equal(run.resultSize, m.board.length, what);
  assert.deepEqual(run.reducerTags(), ["first", "list", "list", "collect", "count"]);
  m.board.forEach((b, j) => {
    const at = `${what} row ${j}`;
    assert.equal(run.request(j), b.request, at);
    assert.deepEqual(run.group(j), b.group, at);
    // Reducer 0: winner = first(O); 1: verdicts = list(value, O); 2: mappings = list(mapping, []); 3: values = collect(value).
    assert.deepEqual(run.ordering(j, 0), b.ordered, at);
    assert.equal(run.winner(j, 0), b.winner, at);
    assert.deepEqual(run.ordering(j, 1), b.ordered, at);
    assert.deepEqual(b.ordered.map((_, i) => run.listProducer(j, 1, i)), b.ordered, at);
    assert.deepEqual(run.ordering(j, 2), b.group, at);
    assert.deepEqual(b.group.map((_, i) => run.listProducer(j, 2, i)), b.group, at);
    assert.deepEqual(b.values.map((_, e) => run.producers(j, 3, e)), b.producers, at);
    assert.throws(() => run.listProducer(j, 1, b.ordered.length), RangeError);
  });
}

describe("§24: Prefer, rebuilt", () => {
  test("the notation encodes to exactly prefer.cbor: 989 octets and the published pin", () => {
    assert.deepEqual([PREFER_BYTES.length, sha(PREFER_FILE)], [PREFER_OCTETS, PREFER_PIN]);
    assert.equal(PREFER, PREFER_FILE);
  });
  test("the hand model: 72 board rows, 42 winners, 72 verdict positions and the 288-octet stream; the last run gives 02 01 00 00 03 01 00 02", () => {
    const models = RUNS.map(model);
    assert.equal(models.reduce((t, m) => t + m.board.length, 0), 72);
    assert.equal(models.reduce((t, m) => t + m.board.filter((b) => b.winner !== null).length, 0), 42);
    assert.equal(models.reduce((t, m) => t + m.board.reduce((u, b) => u + b.verdicts.length, 0), 0), 72);
    assert.equal(models.at(-1)!.stream, "0201000003010002");
    assert.deepEqual(concatenation(models.map((m) => m.stream)), STREAM);
    // §24's prose: K at mask 7 gives ships from 0 and 2, block from 1; L and J give [1,0,2]; mask 6 gives p at 1.
    assert.deepEqual(model(FINAL).board[0]!.ordered, [0, 2, 1]);
    assert.deepEqual([model({ ...FINAL, pref: "L" }).board[0]!.ordered, model({ ...FINAL, pref: "J" }).board[0]!.ordered], [[1, 0, 2], [1, 0, 2]]);
    const six = model({ ...FINAL, mask: 6 }).board[0]!;
    assert.deepEqual([six.winner, six.verdicts, model({ ...FINAL, mask: 6 }).choiceHex], [1, ["ship", "block"], model(FINAL).choiceHex]);
    // With two requests and a nonempty t group the empty z row sorts first: count precedes key.
    assert.deepEqual(model({ requests: ["t", "z"], mask: 1 }).board.map((b) => b.key), ["z", "t"]);
    assert.deepEqual(model({ requests: ["t", "z"], mask: 0 }).board.map((b) => b.key), ["t", "z"]);
  });
});

describe("§24: all 72 reports", () => {
  test("each run: the model's board and choice on execution and on its calculated Basis; the six concatenations; each verifies offline", () => {
    const items: Items6[] = [];
    const streams: string[] = [];
    for (const [n, o] of RUNS.entries()) {
      const m = model(o);
      const p = preferRun(o);
      const x = itemsOf(p);
      items.push(x);
      assert.ok(p.r.outcome.ok);
      const run = p.r.outcome.run;
      assert.deepEqual([enc(runResults(run)[0]!.value), enc(runCandidate(run, 0).value)], [m.choiceHex, m.boardHex], `run ${n}`);
      const ins = runInstruction(run, 0);
      assert.ok(ins.executed && ins.summary !== null);
      inspect(ins.summary, m, `run ${n}`);
      // The calculation of the Basis alone, after the bytes travel.
      const calc = calculated(x.basis, GRAPH());
      const c0 = calculationInstruction(calc, 0, 0);
      assert.ok(c0.executed && c0.operation === "summarize");
      assert.equal(enc(c0.value), m.boardHex);
      inspect(c0.run, m, `Basis ${n}`);
      // Every Basis binds all three arguments, even when no order term runs.
      assert.deepEqual([0, 1, 2].map((k) => calculationArgument(calc, 0, k).present), [true, true, true], `run ${n}`);
      // The stream from the witness's own links.
      const byte = (k: number) => k.toString(16).padStart(2, "0");
      const r = c0.run;
      let s = byte(r.resultSize);
      for (let j = 0; j < r.resultSize; j += 1) {
        const order = r.ordering(j, 1);
        s += byte(r.request(j)) + byte(order.length) + order.map((_, i) => byte(r.listProducer(j, 1, i))).join("");
      }
      streams.push(s);
      assert.equal(verifyPrefer(claimOfItems(x), o).r.ok, true, `run ${n} verifies`);
    }
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
    assert.deepEqual(concatenation(streams), STREAM);
  });

  test("t, mask 7, K: the six published items; L and J give identical Candidates and different Bases", () => {
    const x = itemsOf(preferRun(FINAL));
    for (const k of Object.keys(T_ITEMS) as (keyof typeof T_ITEMS)[]) assert.deepEqual(sized(x[k]), T_ITEMS[k], k);
    const l = itemsOf(preferRun({ ...FINAL, pref: "L" }));
    const j = itemsOf(preferRun({ ...FINAL, pref: "J" }));
    assert.equal(l.candidates, j.candidates);
    assert.notEqual(l.basis, j.basis);
    // Removing m keeps the choice; p wins at input position 1; the verdicts list loses one ship.
    const six = preferRun({ ...FINAL, mask: 6 });
    assert.equal(itemsOf(six).answer, x.answer);
    assert.ok(six.r.outcome.ok);
    const s = runInstruction(six.r.outcome.run, 0);
    assert.ok(s.executed && s.summary !== null);
    assert.equal(s.summary.winner(0, 0), 1);
    // No offers: the requested row exists with None, two empty lists, an empty set and zero.
    const none = preferRun({ ...FINAL, mask: 0 });
    assert.ok(none.r.outcome.ok);
    assert.equal(enc(runCandidate(none.r.outcome.run, 0).value), model({ ...FINAL, mask: 0 }).boardHex);
    const z = runInstruction(none.r.outcome.run, 0);
    assert.ok(z.executed && z.summary !== null);
    assert.deepEqual([z.summary.winner(0, 0), z.summary.ordering(0, 0), z.summary.ordering(0, 1), z.summary.ordering(0, 2)], [null, [], [], []]);
  });
});

describe("§24: the levels", () => {
  const invocationAt = (invocation: string, level: Level) => {
    const it = arrayItems(invocation);
    assert.equal(it[8], tx("replay"));
    it[8] = tx(level);
    return ar(...it);
  };
  test("only the level changes: each level's digests on the same Basis; each verifies at its own level only", () => {
    const x = itemsOf(preferRun(FINAL));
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
      for (const chosen of claims.keys()) {
        assert.equal(verifyPrefer(claim, { ...FINAL, level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      }
    }
  });
  test("the actual Answer and Candidates runs give the projections of the Replay run", () => {
    for (const pref of ["K", "L", "J"] as Pref[]) {
      const o = { ...FINAL, pref };
      const x = itemsOf(preferRun(o));
      for (const level of ["answer", "candidates"] as const) {
        const r = runCalls(selectionOf(PREFER, []), argsOf(o), ["choice"], ["board", "eligible"], level, false, null, [], [], [], () => true);
        assert.ok(r.outcome.ok);
        const local = encodeObservation(r.outcome.observation);
        assert.equal(hex(resultBytes(level === "answer" ? projectResult(local) : local)), level === "answer" ? x.answer : x.candidates, `${pref} ${level}`);
      }
    }
  });
});

describe("§24: edited reports fail", () => {
  /** The candidates pair [record type, [board, eligible]] of a Basis with the board's single row rebuilt. */
  const withBoard = (basis: string, winner: number, verdicts: readonly string[]) => {
    const items = arrayItems(basis);
    const [type, payload] = arrayItems(items[11]!);
    const [, eligible] = arrayItems(payload!);
    const row = ar(num(3), keyP("t"), ar(...["m", "n", "p"].map((y) => bs(REFS[y]!))), ar(tx("block"), tx("ship")), ar(...verdicts.map(tx)),
      ar(offerP(OFFERS[winner]!)));
    items[11] = ar(type!, ar(ar(row), eligible!));
    return ar(...items);
  };
  test("the hand row reproduces the original Basis; p for m, a swap and a dropped ship each fail calculation and verification", () => {
    const x = itemsOf(preferRun(FINAL));
    assert.equal(withBoard(x.basis, 0, ["ship", "ship", "block"]), x.basis);
    for (const [what, edited] of [
      ["p for m", withBoard(x.basis, 2, ["ship", "ship", "block"])],
      ["swapped", withBoard(x.basis, 0, ["ship", "block", "ship"])],
      ["dropped", withBoard(x.basis, 0, ["ship", "block"])],
    ] as const) {
      assert.notEqual(sha(edited), sha(x.basis), what);
      assert.equal(stage(edited, GRAPH()), "fail", what);
      const claim = claimOf(x.evaluation, edited, x.invocation);
      assert.notEqual(sha(claim.replay), sha(x.replay), what);
      assert.equal(verifyPrefer(claim, FINAL).r.ok, false, what);
    }
  });
  test("an empty-request Basis still binds preferred; without it the inputs are rejected and the report fails", () => {
    const o: PreferRun = { requests: [], mask: 7, pref: "K" };
    const x = itemsOf(preferRun(o));
    const items = arrayItems(x.basis);
    const args = arrayItems(items[6]!);
    assert.equal(args.length, 3);
    assert.deepEqual(args.map((a) => arrayItems(a)[0]), ["00", "01", "02"]);
    items[6] = ar(...args.slice(0, 2));
    const edited = ar(...items);
    assert.equal(stage(x.basis, GRAPH()), "pass");
    assert.equal(stage(edited, GRAPH()), "inputs");
    assert.equal(verifyPrefer(claimOf(x.evaluation, edited, x.invocation), o).r.ok, false);
  });
});
