import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Target } from "../src/assertion.ts";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import { type ProgramGraph } from "../src/program.ts";
import { type SummaryRun, type Value } from "../src/value.ts";
import { checkSummary, runSummary } from "../src/internal/value/summary.ts";
import { type ParameterDeclaration } from "../src/internal/value/plan.ts";
import { calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import {
  argsOf, bs, clean, decl, fld, FIRST, itemsOf, K, KEY_T, L, O_TERMS, OFFER_ROW, OFFERS, offersHex, opd, orderOf, PARAMS, PREFER, preferInputs,
  program, requestsHex, sha, summarize, tx, ar, X, type PreferRun,
} from "./prefer-fixture.ts";
import { fits, stops } from "./helpers/programs.ts";
import { bool, list, num, record, set } from "./helpers/types.ts";
import { make } from "./helpers/values.ts";

let graph: ProgramGraph | undefined;
const GRAPH = () => (graph ??= graphOf(PREFER, []));
const run = (o: PreferRun, limits?: Limits, g = GRAPH(), args = argsOf(o), sel = ["choice"]): RunProgramResult =>
  runProgramContext(g, args, sel, null, [], [], [], () => true, limits);
const basisOf = (o: PreferRun) => itemsOf(retain(preferInputs(o))).basis;
const FINAL: PreferRun = { requests: ["t"], mask: 7, pref: "K" };

describe("Prefer at t, mask 7, K: defaults pass and lowered limits stop on both paths", () => {
  test("run and calculation pass defaults and stop under lowered steps and runNodes", () => {
    fits(run(FINAL));
    stops(() => run(FINAL, { steps: 30 }));
    stops(() => run(FINAL, { runNodes: 40 }));
    fits(run({ ...FINAL, mask: 1 }));
    stops(() => run({ ...FINAL, mask: 1 }, { steps: 10 }));
    const inputs = inputsOf(basisOf(FINAL), GRAPH());
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { steps: 30 }));
    stops(() => calculateLowered(inputs, { runNodes: 40 }));
  });
});

const PICK_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("winner"), ar("0b", OFFER_ROW)))));
const PICK = clean(program({
  params: PARAMS, instructions: [decl.ins("board", summarize(opd("requests"), opd("offers"), fld("key"), [["winner", FIRST(orderOf(...O_TERMS))]]))],
  outputs: [decl.out("board", PICK_T, opd("board", "rows"))],
}));
const pick = (who: string) => call("pick", [arg("requests", "relation", opd("requests")), arg("offers", "relation", opd("offers")),
  arg("preferred", "value", X.literal("07", bs(who)))], [], ["board"]);
const TWICE = clean(program({
  params: PARAMS.slice(0, 2), imports: [imp("pick", sha(PICK), iface(PARAMS, [], [port("board", PICK_T)]))],
  instructions: [decl.ins("a", pick(K)), decl.ins("b", pick(L))],
  outputs: [decl.out("ka", PICK_T, opd("a", "board")), decl.out("lb", PICK_T, opd("b", "board"))],
}));
describe("a shared allowance crossed in the second child", () => {
  const args = () => [["requests", value(requestsHex(["t"]))], ["offers", value(offersHex(OFFERS))]] as [string, Value][];
  const TG = () => graphOf(TWICE, [PICK]);
  test("defaults pass and lowered steps and runNodes stop on both paths", () => {
    fits(run(FINAL, undefined, TG(), args(), ["ka", "lb"]));
    stops(() => run(FINAL, { steps: 40 }, TG(), args(), ["ka", "lb"]));
    stops(() => run(FINAL, { runNodes: 50 }, TG(), args(), ["ka", "lb"]));
    const p = retain({ selection: () => selectionOf(TWICE, [PICK]), args, answers: ["ka", "lb"], table: () => [] });
    const inputs = inputsOf(itemsOf(p).basis, TG());
    assert.ok(calculateLowered(inputs, {}).ok);
    stops(() => calculateLowered(inputs, { steps: 40 }));
    stops(() => calculateLowered(inputs, { runNodes: 50 }));
  });
});

const N = (n: bigint | number): Target => ({ kind: "number", numerator: BigInt(n), denominator: 1n });
const B = (v: boolean): Target => ({ kind: "bool", value: v });
const ROW = record(["g", num], ["k", num]);
const KB = record(["key", num]);
const DECLS = (extra: ParameterDeclaration[] = []): ParameterDeclaration[] => [["K", "relation", set(KB)], ["A", "relation", set(ROW)], ...extra];
const rows = (n: number, group: (i: number) => number) => make(set(ROW), Array.from({ length: n }, (_, i) => [["g", N(group(i))], ["k", N(i)]]));
const keys = (ks: readonly number[]) => make(set(KB), ks.map((k) => [["key", N(k)]]));
const G: unknown[] = ["field", ["row"], "g"];
const K_: unknown[] = ["field", ["row"], "k"];
function supplied(reducers: unknown[], extra: ParameterDeclaration[], bindings: [string, Value][], limits?: Limits): SummaryRun {
  const c = checkSummary(["summarize", ["K"], ["A"], G, reducers], DECLS(extra), limits);
  assert.ok(c.ok);
  const r = runSummary(c.summary, bindings, limits);
  assert.ok(r.ok);
  return r.run;
}
function suppliedStops(reducers: unknown[], extra: ParameterDeclaration[], bindings: [string, Value][], limits?: Limits) {
  const c = checkSummary(["summarize", ["K"], ["A"], G, reducers], DECLS(extra));
  assert.ok(c.ok);
  assert.throws(() => runSummary(c.summary, bindings, limits), ExecutionLimit);
}

describe("crossings inside the order", () => {
  test("a lowered step limit stops during a tie; a singleton never compares", () => {
    const flags = make(list(bool), Array.from({ length: 200 }, () => B(true)));
    const extra: ParameterDeclaration[] = [["p", "value", list(bool)]];
    const order = (t: number) => Array.from({ length: t }, () => [["param", "p"], "asc"]);
    const b = (a: Value): [string, Value][] => [["K", keys([0])], ["A", a], ["p", flags]];
    const two = rows(2, () => 0);
    const r = supplied([["f", ["first", order(20)]]], extra, b(two));
    assert.deepEqual([r.ordering(0, 0), r.orderStorage().comparisons], [[0, 1], 1]);
    suppliedStops([["f", ["first", order(20)]]], extra, b(two), { steps: 1_000 });
    assert.equal(supplied([["f", ["first", order(20)]]], extra, b(rows(1, () => 0)), { steps: 1_000 }).orderStorage().comparisons, 0);
  });

  test("an arithmetic crossing in a later term stops under lowered arithmetic", () => {
    const X254 = make(num, N(256n ** 253n));
    const extra: ParameterDeclaration[] = [["x", "value", num]];
    const order = [[K_, "asc"], [["add", ["param", "x"], ["literal", make(num, N(1))]], "asc"]];
    const b = (n: number): [string, Value][] => [["K", keys([0])], ["A", rows(n, () => 0)], ["x", X254]];
    const r = supplied([["l", ["list", K_, order]]], extra, b(200));
    assert.equal(r.ordering(0, 0).length, 200);
    suppliedStops([["l", ["list", K_, order]]], extra, b(200), { arithmetic: 50_000 });
  });
});

describe("modest growth", () => {
  test("one large group: 4,096 rows, at most g⌈log₂ g⌉ comparisons, one position per row per written order", () => {
    const g = 4096;
    const r = supplied([["l", ["list", K_, [[K_, "desc"]]]], ["f", ["first", [[K_, "desc"]]]]], [], [["K", keys([0])], ["A", rows(g, () => 0)]]);
    const s = r.orderStorage();
    assert.ok(s.comparisons <= 2 * g * 12, String(s.comparisons));
    assert.deepEqual([s.descriptors, s.positions, r.winner(0, 1), r.listProducer(0, 0, 0)], [2, 2 * g, g - 1, g - 1]);
  });
  test("many singleton groups: 2,048 requests each of one row; nothing is compared", () => {
    const n = 2048;
    const r = supplied([["f", ["first", [[K_, "desc"]]]]], [], [["K", keys(Array.from({ length: n }, (_, i) => i))], ["A", rows(n, (i) => i)]]);
    assert.deepEqual([r.orderStorage().comparisons, r.orderStorage().positions], [0, n]);
  });
  test("many empty orders: 64 first([]) fields over one group of 2,048 rows copy and scan nothing; misses retain nothing", () => {
    const g = 2048;
    const reducers = Array.from({ length: 64 }, (_, i) => [`f${String(i).padStart(2, "0")}`, ["first", []]]);
    const r = supplied(reducers, [], [["K", keys([0, 1])], ["A", rows(g, () => 0)]]);
    assert.deepEqual(r.orderStorage(), { descriptors: 128, positions: 0, rowVisits: 0, comparisons: 0 });
    const hit = [0, 1].find((j) => r.request(j) === 0)!;
    assert.deepEqual([r.winner(hit, 0), r.winner(hit, 63), r.winner(1 - hit, 0)], [0, 0, null]);
    assert.deepEqual(r.ordering(1 - hit, 5), []);
    // With the same empty order the list still needs each row once, even beside all 64 winners.
    const mixed = supplied([...reducers, ["items", ["list", K_, []]]], [], [["K", keys([0])], ["A", rows(g, () => 0)]]);
    assert.deepEqual(mixed.orderStorage(), { descriptors: 65, positions: 0, rowVisits: g, comparisons: 0 });
    assert.equal(mixed.listProducer(0, 64, g - 1), g - 1);
  });
});
