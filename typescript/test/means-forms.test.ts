// Slice 3.51 (docs/alg2/3-51-program-means.md), evidence 4: §26's edits and controls standalone and in
// a resolved graph, the plan of a numeric summary (spans, tags, directions, parameters), binder scope,
// misuse of inspection, meter reuse, fresh process loads and the two #362 controls.
//
// Spans (hand). byMapping's item is ["summarize", K, A, E, [[total, [sum, V]], [n, [count]], [avg,
// [mean, V]]]]: E at [3], total's V at [4, 0, 1, 1] and avg's V at [4, 2, 1, 1]. V is spelled out
// twice, so the two spans hold equal octets at different offsets; count has no span. Every direction is
// null. credit is read only inside V's then-arm, so the plan's parameters are [2] for both summaries
// and [] for distinct.
//
// The valid variant (hand). avg = mean(sub(0, V)) negates each term: at t, mask 7, credit 1 mappings has
// terms 1, −1, 1, total Some(1) and avg Some(−(1 − 1 + 1)/3) = Some(−1/3); sources has terms 1, −1,
// total Some(0) and avg Some(0).
//
// #362, the sparse walk (hand). Prefer with spare (Key) appended and winner's order replaced by the
// preferred-writer test alone, once or twice, at mask 0 and {t}: spare is never read, so the Basis omits
// it and the calculation binds the root sparsely. The summary's reads are E (field, row: 2), winner's
// order terms (eq, field, row, param: 4 each), verdicts' V (field, row: 2) and O (6 + 2 = 8), mappings'
// V (2) and values' V (2). The second copy adds exactly 4 lookups. No offer exists, so no term runs:
// the executed occurrences are equal.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { calculationArgument } from "../src/calculation.ts";
import { CalculationWork } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { checkProgram, programInstruction, resolveProgram, runInstruction, runResults, ProgramWork } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { SummaryRun } from "../src/value.ts";
import { Unimplemented } from "../src/restricted.ts";
import { calculated, inputsOf } from "./calculation-fixture.ts";
import { lowered, PROGRAM_LIMITS, runContextWith } from "../src/internal/program.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { retain } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { iface, imp, port, table } from "./calls-fixture.ts";
import {
  ar, argsOf as preferArgs, BOARD, clean, COLLECT, COUNT as PREFER_COUNT, decl, enc, fld, FIRST, itemsOf, KEY_T, keyP, LIST, OFFERS_T, opd, orderOf,
  PARAMS as PREFER_PARAMS, PREF_EQ, prefer, REQ_T, sha, tx, unhex, X,
} from "./prefer-fixture.ts";
import {
  argsOf, BY_MAPPING, BY_SOURCE, COUNT, CREDITS, DISTINCT_T, MEAN, MEAN_T, model, numP, PARAMS, q, qadd, qdiv, show, SUM, tally, TALLY, tallyRun,
  tallyInputs, termOf, V, verifyTally,
} from "./tally-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { bs } from "./hand.ts";
import type { Q } from "./tally-fixture.ts";

/** One t row of a numeric summary by hand: (avg, t, n, total), both Some. */
const tRow = (avg: Q, total: Q, n: number) => standalone(MEAN_T, ar(ar(ar(numP(avg)), keyP("t"), numP(q(n)), ar(numP(total)))));

const check = (h: string) => refusal(checkProgram(unhex(h)) as never);
const AT = (k: number) => `invalid-program [["instructions",${k}]]`;
const REDUCERS3 = (total = SUM(), avg = MEAN(), names: readonly [string, string, string] = ["total", "n", "avg"]) =>
  [[names[0], total], [names[1], COUNT], [names[2], avg]] as [string, string][];

/** §26's edit table: one reducer replaced, by name. */
const EDITS: [string, [string, string][]][] = [
  ["sum with no operand", REDUCERS3(ar(tx("sum")))],
  ["mean with two operands", REDUCERS3(undefined, ar(tx("mean"), V, V))],
  ["row.value for total", REDUCERS3(SUM(fld("value")))],
  ["Some(credit) for avg", REDUCERS3(undefined, MEAN(X.some(X.param("credit"))))],
  ["row.n in total", REDUCERS3(SUM(fld("n")))],
  ["row.n in avg", REDUCERS3(undefined, MEAN(fld("n")))],
  ["param offers", REDUCERS3(SUM(X.param("offers")))],
  ["param absent", REDUCERS3(undefined, MEAN(X.param("absent")))],
  ["V wrapped in a case binding bySource", REDUCERS3(SUM(X.kase(X.some(V), V, "bySource", X.local("bySource"))))],
  ["avg renamed total", REDUCERS3(undefined, undefined, ["total", "n", "total"])],
  ["avg renamed key", REDUCERS3(undefined, undefined, ["total", "n", "key"])],
];
/** Both answer labels on byMapping and no candidate designation: bySource is idle. */
const REDIRECTED = [
  decl.out("mappings", MEAN_T, opd("byMapping", "rows")), decl.out("sources", MEAN_T, opd("byMapping", "rows")),
];

describe("§26: which expressions are valid?", () => {
  test("each edit at byMapping is invalid-program at instructions[1]; at bySource at instructions[2], even idle", () => {
    assert.equal(check(TALLY), "ok");
    const pins = new Set<string>();
    for (const [what, reducers] of EDITS) {
      const atMapping = tally({ byMapping: BY_MAPPING(reducers) });
      const atSource = tally({ bySource: BY_SOURCE(reducers), outputs: REDIRECTED });
      assert.equal(check(atMapping), AT(1), what);
      assert.equal(check(atSource), AT(2), what);
      pins.add(sha(atMapping));
      pins.add(sha(atSource));
    }
    // Each edited program has its own pin.
    assert.equal(pins.size, 2 * EDITS.length);
    // The same faults when each edited program is resolved as a root graph under its own pin.
    for (const [what, reducers] of EDITS) {
      for (const [h, k] of [[tally({ byMapping: BY_MAPPING(reducers) }), 1], [tally({ bySource: BY_SOURCE(reducers), outputs: REDIRECTED }), 2]] as const) {
        assert.equal(refusal(resolveProgram(unhex(sha(h)), table([h]).lookup) as never), AT(k), `resolved ${what}`);
      }
    }
    // The redirected program itself is valid, with bySource idle.
    assert.equal(check(tally({ outputs: REDIRECTED })), "ok");
  });

  test("order of checks: tag and arity before V; declaration order across reducers; a Bytes selection inside V is checked (3.58)", () => {
    // Superseded by slice 3.56 (docs/alg2/3-56-reference-prefixes.md, item 4): prefix of two Numbers
    // is a type fault now. Superseded by slice 3.57 (docs/alg2/3-57-occurrences.md, item 3): so is
    // occurrence of two Numbers. Superseded by slice 3.58 (docs/alg2/3-58-bytes.md, item 4): the
    // Bytes selection that kept these stops checks, so a sum of its Text is an ordinary type fault
    // and the order controls compare faults with a pending instruction, which still stops. Superseded
    // by slice 3.59 (docs/alg2/3-59-union.md): union checks now, so the pending walk stopped instead;
    // by slice 3.61 (docs/alg2/3-61-reach.md) walk checks too, so the pending probe stopped; by slice
    // 3.64 (docs/alg2/3-64-ready.md) probe checks, so no instruction form stops.
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(ar(tx("prefix"), fld("value"), fld("value"))))) })), AT(1));
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(ar(tx("occurrence"), fld("value"), fld("value"))))) })), AT(1));
    const media = ar(tx("field"), ar(tx("literal"), ar("03", ar(tx("text/plain"), bs("")))), tx("media"));
    const pending = decl.ins("pending", ar(tx("probe"), opd("offers"), opd("offers")));
    const unioned = decl.ins("pending", ar(tx("union"), opd("offers"), opd("offers")));
    // Arity first, then V: a sum of a Text is a type fault.
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(ar(tx("sum"), media, V))) })), AT(1));
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(media))) })), AT(1));
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(fld("value")), MEAN(media))) })), AT(1));
    // Declaration order across instructions: an earlier fault before a later pending instruction, and
    // an earlier pending instruction before a later fault.
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(media))), after: [pending] })), AT(1));
    // Slice 3.64 (docs/alg2/3-64-ready.md) checks probe: the former pending probe is a fault at its own position.
    assert.equal(check(tally({ before: [pending], byMapping: BY_MAPPING(REDUCERS3(SUM(media))) })), AT(0));
    // The former stop checks: an earlier union no longer hides the later fault.
    assert.equal(check(tally({ before: [unioned], byMapping: BY_MAPPING(REDUCERS3(SUM(media))) })), AT(2));
    assert.equal(check(tally({ bySource: BY_SOURCE(REDUCERS3(SUM(media))) })), AT(2));
  });

  test("through an import: the child's fault carries the import prefix; the unedited child resolves", () => {
    const child = tally({ bySource: BY_SOURCE(EDITS[0]![1]) });
    const parentOf = (c: string) => clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...PARAMS), ar(),
      ar(imp("tally", sha(c), iface(PARAMS, [], [port("mappings", MEAN_T), port("sources", MEAN_T), port("eligible", OFFERS_T), port("evidence", DISTINCT_T)]))),
      ar(), ar(decl.out("eligible", OFFERS_T, opd("offers")))));
    const resolve = (c: string) => resolveProgram(unhex(sha(parentOf(c))), table([parentOf(c), c]).lookup);
    assert.equal(refusal(resolve(child) as never), `invalid-program [["imports",0],["instructions",2]]`);
    assert.equal(refusal(resolve(TALLY) as never), "ok");
  });

  test("the valid variant avg = mean(sub(0, V)): mappings Some(1) and Some(−1/3), sources both Some(0)", () => {
    const negV = X.bin("sub", X.literal("01", numP(q(0))), V);
    const variant = tally({ byMapping: BY_MAPPING(REDUCERS3(undefined, MEAN(negV))), bySource: BY_SOURCE(REDUCERS3(undefined, MEAN(negV))) });
    // By hand from the terms.
    const neg = (values: readonly string[]) => {
      const terms = values.map((v) => termOf(v, CREDITS[0]!));
      const total = terms.reduce(qadd);
      const negated = terms.map((t) => q(-t.n, t.d)).reduce(qadd);
      return [show(total), show(qdiv(negated, BigInt(terms.length)))];
    };
    assert.deepEqual(neg(["ship", "block", "ship"]), ["Some(1)", "Some(-1/3)"]);
    assert.deepEqual(neg(["ship", "block"]), ["Some(0)", "Some(0)"]);
    const p = tallyRun({ program: variant });
    assert.ok(p.r.outcome.ok);
    const [mappings, sources] = runResults(p.r.outcome.run);
    assert.equal(enc(mappings!.value), tRow(q(-1, 3), q(1), 3));
    assert.equal(enc(sources!.value), tRow(q(0), q(0), 2));
    // The original's sources are unchanged by the edit.
    assert.equal(enc(sources!.value), model().sources.hex);
    const x = itemsOf(p);
    assert.equal(verifyTally({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation }, { program: variant }).r.ok, true);
  });

  test("single-output selections on the original pin: mappings with eligible; evidence is idle there; sources has both", () => {
    const run = (answers: string[], candidates: string[]) =>
      runCalls(selectionOf(TALLY, []), argsOf(), answers, candidates, "candidates", false, null, [], [], [], () => true);
    const m = model();
    const a = run(["mappings"], ["eligible"]);
    assert.ok(a.outcome.ok);
    const idle = run(["mappings"], ["eligible", "evidence"]);
    assert.ok(!idle.outcome.ok);
    assert.deepEqual([idle.outcome.reason, JSON.stringify(idle.outcome.site)], ["invalid-binding", "[]"]);
    const s = run(["sources"], ["eligible", "evidence"]);
    assert.ok(s.outcome.ok);
    assert.ok(Buffer.from(resultBytes(encodeObservation(s.outcome.observation))).toString("hex").includes(m.distinctHex.slice(-40)));
    // The same selections retained and verified offline.
    for (const [answers, candidates] of [[["mappings"], ["eligible"]], [["sources"], ["eligible", "evidence"]]] as const) {
      const p = tallyRun({ answers, candidates });
      const x = itemsOf(p);
      assert.equal(verifyTally({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation }, { answers, candidates }).r.ok, true);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The plan

describe("the plan of a numeric summary", () => {
  const SPAN = (h: string, path: readonly number[], at: string) => {
    // The octets of `at` appear in the program at the span's offsets.
    const b = unhex(h);
    return { path, octets: at, found: (s: { start: number; end: number }) => Buffer.from(b.subarray(s.start, s.end)).toString("hex") === clean(at) };
  };
  test("byMapping and bySource: E at [3], V at [4,0,1,1] and [4,2,1,1], two equal spans at different offsets; tags; null directions; credit", () => {
    const r = checkProgram(unhex(TALLY));
    assert.ok(r.ok);
    for (const k of [1, 2]) {
      const ins = programInstruction(r.plan, k);
      assert.deepEqual(ins.reducers, ["total", "n", "avg"]);
      assert.deepEqual(ins.reducerTags, ["sum", "count", "mean"]);
      assert.deepEqual(ins.reducerDirections, [null, null, null]);
      assert.deepEqual(ins.parameters, [2]);
      assert.deepEqual(ins.expressions.map((x) => x.path), [[3], [4, 0, 1, 1], [4, 2, 1, 1]]);
      const [e, v1, v2] = ins.expressions;
      assert.ok(SPAN(TALLY, [3], fld("key")).found(e!));
      assert.ok(SPAN(TALLY, [4, 0, 1, 1], V).found(v1!) && SPAN(TALLY, [4, 2, 1, 1], V).found(v2!));
      assert.notEqual(v1!.start, v2!.start);
      assert.equal(v1!.end - v1!.start, v2!.end - v2!.start);
    }
    assert.deepEqual(programInstruction(r.plan, 0).parameters, []);
  });

  test("mixed tags in one summary: spans in declaration order, an order term inside list and first, none for count", () => {
    const reducers: [string, string][] = [
      ["c", COUNT], ["s", SUM(fld("ratio"))], ["l", LIST(fld("ratio"), orderOf([fld("ratio"), "desc"]))], ["m", MEAN(X.param("credit"))],
      ["k", COLLECT(fld("ratio"))], ["f", FIRST(orderOf([fld("ratio"), "asc"], [fld("ratio"), "asc"]))],
    ];
    const RATIO_T = ar("0d", ar("0e", ar(ar(tx("key"), KEY_T), ar(tx("ratio"), "01"))));
    const h = clean(ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(PARAMS[0]!, decl.param("r", "relation", RATIO_T), PARAMS[2]!), ar(), ar(),
      ar(decl.ins("s", ar(tx("summarize"), opd("requests"), opd("r"), fld("key"), ar(...reducers.map(([n, x]) => ar(tx(n), x)))))),
      ar(decl.out("k", REQ_T, opd("requests")))));
    const r = checkProgram(unhex(h));
    assert.ok(r.ok, refusal(r as never));
    const ins = programInstruction(r.plan, 0);
    assert.deepEqual(ins.reducerTags, ["count", "sum", "list", "mean", "collect", "first"]);
    assert.deepEqual(ins.reducerDirections, [null, null, ["desc"], null, null, ["asc", "asc"]]);
    assert.deepEqual(ins.expressions.map((x) => x.path), [[3], [4, 1, 1, 1], [4, 2, 1, 1], [4, 2, 1, 2, 0, 0], [4, 3, 1, 1], [4, 4, 1, 1], [4, 5, 1, 1, 0, 0],
      [4, 5, 1, 1, 1, 0]]);
    // The parameter read only by mean's V, on an idle instruction, is in the plan.
    assert.deepEqual(ins.parameters, [2]);
    // The repeated order term keeps two spans of equal octets within one order.
    const [a, b] = ins.expressions.slice(-2);
    assert.notEqual(a!.start, b!.start);
    assert.equal(Buffer.from(unhex(h).subarray(a!.start, a!.end)).toString("hex"), Buffer.from(unhex(h).subarray(b!.start, b!.end)).toString("hex"));
  });

  test("#362: §24's repeated-pair control keeps both spans within one order", () => {
    const repeated = orderOf([PREF_EQ, "desc"], [PREF_EQ, "desc"]);
    const h = prefer({ board: BOARD([["winner", FIRST(repeated)], ["verdicts", LIST(fld("value"))], ["mappings", LIST(fld("mapping"), orderOf())],
      ["values", COLLECT(fld("value"))], ["count", PREFER_COUNT]]) });
    const r = checkProgram(unhex(h));
    assert.ok(r.ok);
    const ins = programInstruction(r.plan, 0);
    const within = ins.expressions.filter((x) => x.path.length === 6 && x.path[1] === 0);
    assert.deepEqual(within.map((x) => x.path), [[4, 0, 1, 1, 0, 0], [4, 0, 1, 1, 1, 0]]);
    assert.notEqual(within[0]!.start, within[1]!.start);
    const octets = within.map((x) => Buffer.from(unhex(h).subarray(x.start, x.end)).toString("hex"));
    assert.deepEqual(octets, [clean(PREF_EQ), clean(PREF_EQ)]);
  });

  test("binder scope: a binder inside one V is not visible in the other; a V binder may reuse a name free elsewhere", () => {
    const bound = X.kase(X.some(X.param("credit")), X.literal("01", numP(q(0))), "c", X.local("c"));
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(bound), MEAN(bound))) })), "ok");
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(bound), MEAN(X.local("c")))) })), AT(1));
    assert.equal(check(tally({ byMapping: BY_MAPPING(REDUCERS3(SUM(X.local("c")), MEAN(bound))) })), AT(1));
    // The grouping expression's scope does not reach V either.
    assert.equal(check(tally({ byMapping: ar(tx("summarize"), opd("requests"), opd("offers"),
      X.kase(X.some(fld("key")), fld("key"), "g", X.local("g")), ar(...REDUCERS3(SUM(X.local("g"))).map(([n, x]) => ar(tx(n), x)))) })), AT(1));
  });

  test("a value parameter read only inside a numeric arm that never runs is still bound in every Basis", () => {
    // Mask 2 has only n's block: the then-arm never runs, yet credit is in the plan and the Basis.
    const p = tallyRun({ mask: 2, credit: CREDITS[2]! });
    const calc = calculated(itemsOf(p).basis, graphOf(TALLY, []));
    assert.ok(calculationArgument(calc, 0, 2).present);
    assert.equal(itemsOf(p).answer, model({ mask: 2 }).answer);
  });
});

// ---------------------------------------------------------------------------------------------
test("sparse calculation checks both numeric terms in each summary when spare is absent", () => {
  const credit = X.param("credit");
  const lookups = (total: string, avg: string) => {
    const reducers = [["total", SUM(total)], ["n", COUNT], ["avg", MEAN(avg)]] as const;
    const h = tally({
      params: [...PARAMS, decl.param("spare", "value", "07")],
      byMapping: BY_MAPPING(reducers), bySource: BY_SOURCE(reducers),
    });
    const inputs = tallyInputs({ program: h, requests: ["t"], mask: 7 });
    const spare = preferArgs({ pref: "K" })[2]![1];
    const basis = itemsOf(retain({ ...inputs, args: () => [...inputs.args(), ["spare", spare]] })).basis;
    const m = new CalculationWork();
    const c = calculated(basis, graphOf(h, []), m);
    assert.deepEqual([calculationArgument(c, 0, 2).present, calculationArgument(c, 0, 3).present], [true, false]);
    return m.expression.lookups;
  };
  // V has seven nodes (if, eq, field, row, two literals and param). Replacing
  // a single param with V adds six checks in each of the two summaries.
  const base = lookups(credit, credit);
  assert.equal(lookups(V, credit) - base, 12);
  assert.equal(lookups(credit, V) - base, 12);
  assert.equal(lookups(V, V) - base, 24);
});

// #362: the sparse walk over order terms

describe("#362: a Basis that omits an undemanded root value parameter", () => {
  const SPARE_PARAMS = [...PREFER_PARAMS, decl.param("spare", "value", "07")];
  const withOrder = (order: string) => prefer({
    params: SPARE_PARAMS,
    board: BOARD([["winner", FIRST(order)], ["verdicts", LIST(fld("value"))], ["mappings", LIST(fld("mapping"), orderOf())], ["values", COLLECT(fld("value"))],
      ["count", PREFER_COUNT]]),
  });
  const ONCE = withOrder(orderOf([PREF_EQ, "desc"]));
  const TWICE = withOrder(orderOf([PREF_EQ, "desc"], [PREF_EQ, "desc"]));
  const args = () => [...preferArgs({ requests: ["t"], mask: 0, pref: "K" }), ["spare", preferArgs({ pref: "L" })[2]![1]]] as never;
  const basisOf = (h: string) => itemsOf(retain({ selection: () => selectionOf(h, []), args, answers: ["choice"], candidates: ["board", "eligible"], table: () => [] })).basis;
  test("the repeated preferred-writer test adds four sparse lookups and no executed occurrence; spare stays out of the Basis", () => {
    const meters = [ONCE, TWICE].map((h) => {
      const inputs = inputsOf(basisOf(h), graphOf(h, []));
      const m = new CalculationWork();
      const c = calculated(inputs, null, m);
      // spare (position 3) is not bound; preferred (2) is.
      assert.deepEqual([calculationArgument(c, 0, 2).present, calculationArgument(c, 0, 3).present], [true, false]);
      return m;
    });
    assert.equal(meters[1]!.expression.lookups - meters[0]!.expression.lookups, 4);
    assert.equal(meters[1]!.expression.executed, meters[0]!.expression.executed);
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection and misuse

describe("inspecting a numeric summary", () => {
  test("forged handles and wrong tags throw; inspection arrays are fresh; old runs keep their figures after a rerun on one meter", () => {
    assert.throws(() => SummaryRun.prototype.numericVisits.call({} as never), TypeError);
    const first = tallyRun({});
    assert.ok(first.r.outcome.ok);
    const s = runInstruction(first.r.outcome.run, 1).executed ? runInstruction(first.r.outcome.run, 1) : null;
    assert.ok(s !== null && s.executed && s.summary !== null);
    const sr = s.summary;
    // Reducer 0 is sum, 2 mean: neither is collect, list or first.
    assert.throws(() => sr.producers(0, 0, 0), TypeError);
    assert.throws(() => sr.ordering(0, 2), TypeError);
    assert.throws(() => sr.winner(0, 0), TypeError);
    assert.throws(() => sr.listProducer(0, 2, 0), TypeError);
    // A bad result position is checked first.
    assert.throws(() => sr.ordering(1, 0), RangeError);
    const group = sr.group(0);
    group.push(99);
    const tags = sr.reducerTags();
    tags[0] = "count";
    assert.deepEqual([sr.group(0), sr.reducerTags()], [[0, 1, 2], ["sum", "count", "mean"]]);
    const plan = checkProgram(unhex(TALLY));
    assert.ok(plan.ok);
    const ins = programInstruction(plan.plan, 1);
    (ins.expressions as unknown as unknown[]).length = 0;
    (ins.reducerTags as string[])[0] = "first";
    assert.deepEqual([programInstruction(plan.plan, 1).expressions.length, programInstruction(plan.plan, 1).reducerTags], [3, ["sum", "count", "mean"]]);
    // Two runs on one meter: the meter accumulates 91 occurrences and 84 units each; each run keeps its own figures.
    const meter = new ProgramWork();
    const runs = CREDITS.slice(0, 2).map((credit) => {
      const r = runContextWith(graphOf(TALLY, []), argsOf({ credit }), ["mappings", "sources"], null, [], [], [], () => true, meter, lowered(PROGRAM_LIMITS));
      assert.ok(r.ok);
      return r.run;
    });
    // Credit 1/2: each addition 1/2 + (−1) and −1/2 + 1/2 has widths 1, 1, 1, 1 (12 units), so both runs spend 84.
    assert.deepEqual([meter.executed, meter.expressions.executed, meter.expressions.arithmeticUnits], [6, 182, 168]);
    assert.deepEqual(runs.map((r) => runResults(r).map((x) => enc(x.value))),
      CREDITS.slice(0, 2).map((credit) => [model({ credit }).mappings.hex, model({ credit }).sources.hex]));
    assert.equal(sr.numericVisits(), 6);
    assert.equal(enc(sr.result), model().mappings.hex);
  });
});

describe("fresh process loads", () => {
  test("each changed source module loaded first: a program sum checks and runs, and the visit counter guards its handle", () => {
    for (const first of ["value", "internal/program", "program"]) {
      const probe = spawnSync(process.execPath, ["--max-old-space-size=1500", "--input-type=module", "-e", `
        import assert from "node:assert/strict";
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { SummaryRun } = await load("value");
        const { checkProgram, programInstruction } = await load("program");
        assert.throws(() => SummaryRun.prototype.numericVisits.call({}), TypeError);
        const r = checkProgram(Buffer.from(${JSON.stringify(TALLY)}, "hex"));
        assert.equal(r.ok, true);
        assert.deepEqual(programInstruction(r.plan, 2).expressions.map((x) => x.path), [[3], [4, 0, 1, 1], [4, 2, 1, 1]]);
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});
