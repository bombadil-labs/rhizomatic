// Slice 3.49 (docs/alg2/3-49-program-correlate.md), evidence 1 and 2: vectors/alg2/replay.md §22, Accord
// run as a pinned program through retention, calculation and offline verification, under both roles
// and both slot orders, and the two copy edits of "What changes when a copy disappears?". Every
// expected figure is derived before the witness runs: Accord's bytes by the hand encoder of
// ./accord-fixture.ts, every key, group, hit, copy, decision and output by its hand model, the
// invocation by the hand root encoder, the evaluation from the 28 stipulated entries of the (L,R)
// stores, and the remaining items from §22's published lengths and digests.
//
// Why does c → b dispute? The pointers of c name a and b. Row 1 (target b) finds grant 5, which names
// c → b but lists only J; row 0 (target a) finds grant 6, which lists K but names c → a. The predicate
// must hold for one (pointer, grant) combination, so the same read gives c → a one hit and c → b none.
// Why can two hits remove f where four did not? Under uses, a's four hits suppress f, but c suppresses
// a, so they do not act. Under quotes only row 3 (the quotes pointer) has the role; its two hits
// suppress f, and c's two disputes leave a standing.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculationCorrection, calculationCorrelate, calculationCorrelatePointer, calculationCorrelateRow, calculationExists, calculationPair,
  calculationSourceContributor, calculationSourceRead, calculationSourceRow, calculationSourceUse,
} from "../src/calculation.ts";
import {
  correctionJudgment, correctionSource, correctionSourceContributors, correctionSourceMisses, correctionSourceRead, correctionSourceReadOf,
  correctionSourceRow, correctionSourceUses, correctionVisit, inspectCorrection,
} from "../src/correct.ts";
import { checkProgram, programInstruction, runCandidate, runCorrection, runCorrelateOperand, runExistsOperand, runResults, type ProgramRun } from "../src/program.ts";
import {
  encodeValue, encodeValuePair, judgmentCorrelate, judgmentCorrelatePointer, judgmentCorrelateRow, judgmentExists, judgmentSite, judgmentSiteKind,
  ruleCorrelate, ruleCorrelateOperand, ruleOperand, ruleOperands, type Value,
} from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { arrayItems, textOf, valueOf } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { answersOf } from "./reproduce-fixture.ts";
import { L0, pointersAt, qPtr, R0, withhold, type Store } from "./rows-fixture.ts";
import {
  a, ACCORD, ACCORD_OCTETS, ACCORD_PIN, accordRun, ar, argHexes, b, bs, c, claimOfItems, d, decisionRows, emptyAnswers, f, grantsHex, G_ROWS,
  handEvaluation, handInvocation, hex, itemsOf, K, letterOf, model, REF, sha, sized, tx, unhex, verifyAccord, type AccordRun, type Items6, type Model,
} from "./accord-fixture.ts";
import { OPT_REF } from "./helpers/claims.ts";

// ---------------------------------------------------------------------------------------------
// Published figures (§22)

const PUBLISHED = {
  uses: {
    answer: [95, "606d8be447566038f422f938fd547cae50c92a71852893dd47586abf46281c93"],
    candidates: [930, "e0a3fc606b4ee3aca50fd40361cb87a75b249d28d1f2aeee613bb9ca20bc2729"],
    invocation: [1034, "ebf33085759d54549ccccac985ff0b303a8696ebb043e25dab9b76b3ffe7ee3c"],
    evaluation: [14448, "3d6ee5e2395874b4b6956cfe4995b0f314cb67fb83be659c27fcc39fcc88a0e1"],
    basis: [9905, "8f49e47219f541c211480db5a3bda14c715aa5202c4e5b05945f5c320cc58279"],
    replay: [98, "f97b8a3fa00be754664286a37f64b1483db9b2d1bbc2318d150fdb691010444b"],
  },
  quotes: {
    answer: [60, "d49ca0ad5d81ac3a5d4f8e89dff6cc8419fc37dc3f1a2c5f908659507cef37c6"],
    candidates: [928, "a0b131f2884d968f15ac13a264283061d1023e8423593bb209f0f2cd742d5494"],
    invocation: [1036, "ed09eb3c773ab28e7b0ac1576b252345314f5e732c04fd1fb87b796c5b928e3d"],
    evaluation: [14448, "f3b59fec2b1261b704d81116151981565b5ea17ed74d0a1b80bd167ae6042d34"],
    basis: [9905, "7a004c1b09d64881f93fe0276383a2adfb3d2020ce18e6c8465bef0f27f10374"],
    replay: [98, "f4a080cf5c6e6ef0533168770175c7de54f523c157ea8fca14943a281b54d426"],
  },
} as const;
const COPY_EDITS = {
  "12": { basis: [9789, "ec9b0d6cd98b1dcef1a0b9b5cbed6fd28cfc58880b4fdb388e0d9ad7c646e4a0"], replay: "d0129951d27968719db8f4e4d5345efd1560c628ba2987e9d109eccefcc5eb84" },
  "12 and 26": { basis: [9673, "1beb95074430991b7248ce9684c2ed8696ffdda448401b9f1e96213f4c571d74"], replay: "eea578d2ee9c0942cc063816fc18be4d30a12eedacc19b8478c0261f2811d5ed" },
} as const;
type Role = "uses" | "quotes";
const ROLES: readonly Role[] = ["uses", "quotes"];

const cache = new Map<string, Items6>();
const items = (o: AccordRun = {}): Items6 => {
  const k = JSON.stringify(o);
  let x = cache.get(k);
  if (x === undefined) {
    x = itemsOf(accordRun(o));
    cache.set(k, x);
  }
  return x;
};
const ranOf = (o: AccordRun = {}): ProgramRun => {
  const p = accordRun(o);
  assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
  return p.r.outcome.run;
};
const pairHex = (v: Value) => hex(encodeValuePair(v).bytes);
const standalone = (v: Value) => hex(encodeValue(v).bytes);
/** The pair hex of the typed key E or F: Some(Ref) or None. */
const keyPair = (l: string | null) => ar(OPT_REF, l === null ? "80" : ar(bs(REF[l]!)));
const letterAt = (hexRef: string) => letterOf(hexRef);

// ---------------------------------------------------------------------------------------------

describe("§22: Accord by hand and the twelve published items", () => {
  test("Accord: 710 octets at the published pin; operands D, roles and grants; the correlate site follows grants", () => {
    assert.deepEqual([unhex(ACCORD).length, sha(ACCORD)], [ACCORD_OCTETS, ACCORD_PIN]);
    const r = checkProgram(unhex(ACCORD));
    assert.ok(r.ok, refusal(r));
    const fix = programInstruction(r.plan, 0);
    // D and roles stay operands 0 and 1; one link per correlate appearance follows.
    assert.deepEqual(fix.operands, [{ kind: "parameter", parameter: 0 }, { kind: "parameter", parameter: 1 }, { kind: "parameter", parameter: 2 }]);
    // The rule reads K (3) and role (4).
    assert.deepEqual(fix.parameters, [3, 4]);
    const rule = fix.correct!.rule;
    assert.equal(ruleOperands(rule), 1);
    assert.equal(ruleCorrelateOperand(rule, 0, 0), 0);
    // The nullable accessors of another kind stay null.
    assert.equal(ruleOperand(rule, 0, 0), null);
    // No declaration backs a program operand: the empty name and position -1; the key type is Option(Ref).
    assert.deepEqual(ruleCorrelate(rule, 0, 0), { relation: "", position: -1, key: { kind: "option", of: { kind: "ref" } } });
  });

  test("the 28 entries by hand: 20 incoming and 8 pointers answers, 16 empty, 56 authentications", () => {
    assert.equal(emptyAnswers(), 16);
    const ev = arrayItems(handEvaluation(handInvocation()));
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [28, 56]);
  });

  for (const role of ROLES) {
    test(`${role}: the six published items; the invocation and evaluation by hand; the Replay names both digests`, () => {
      const x = items({ role });
      for (const k of Object.keys(PUBLISHED[role]) as (keyof Items6)[]) assert.deepEqual(sized(x[k]), PUBLISHED[role][k], `${role} ${k}`);
      assert.equal(x.invocation, handInvocation({ role }));
      assert.equal(x.evaluation, handEvaluation(x.invocation));
      assert.equal(x.replay, ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(x.evaluation)), bs(sha(x.basis))));
      // Every one of the five arguments is demanded: the Basis carries all of them.
      const basisArgs = arrayItems(arrayItems(x.basis)[6]!).map((e) => arrayItems(e));
      assert.deepEqual(basisArgs.map(([o]) => o), ["00", "01", "02", "03", "04"]);
      assert.deepEqual(basisArgs.map(([, p]) => p), argHexes({ role }));
    });
  }

  test("the uses and quotes reports differ only where the role does; the evaluation's requests agree", () => {
    const u = items({ role: "uses" });
    const q = items({ role: "quotes" });
    assert.deepEqual(arrayItems(arrayItems(u.evaluation)[6]!), arrayItems(arrayItems(q.evaluation)[6]!));
    assert.deepEqual(arrayItems(arrayItems(u.evaluation)[7]!), arrayItems(arrayItems(q.evaluation)[7]!));
  });
});

// ---------------------------------------------------------------------------------------------
// The run: every pair, site, key, group, hit, copy, decision and output against the hand model

/** Check one run against the hand model: outputs, visits, reads, pairs and every row of every site. */
function checkRun(run: ProgramRun, m: Model, o: AccordRun): void {
  // keep is selected; causes and decisions are designated.
  const results = [...runResults(run).map((r) => r.value), runCandidate(run, 0).value, runCandidate(run, 1).value].map(standalone);
  assert.deepEqual(results, [m.survivors, m.causes, m.decisions], "the three outputs");
  const step = runCorrection(run, 0, 0);
  assert.ok(step.executed);
  const k = step.correction;
  const fields = inspectCorrection(k);
  assert.deepEqual(Array.from({ length: fields.visits }, (_, i) => letterAt(hex(correctionVisit(k, i)))), m.visits);
  const rows = decisionRows(m);
  const op = runCorrelateOperand(run, 0, 0, 0, 0)!;
  assert.deepEqual([op.operand, op.link], [2, { kind: "parameter", parameter: 2 }]);
  assert.equal(pairHex(op.value!), grantsHex(o.grants));
  assert.equal(runExistsOperand(run, 0, 0, 0, 0), null, "the exists accessor of another kind stays null");
  let tested = 0;
  m.pairs.forEach((p, e) => {
    const row = rows[e]!;
    const j = correctionJudgment(k, row)!;
    assert.equal(judgmentSiteKind(j, 0, 0), "correlate");
    assert.equal(judgmentExists(j, 0, 0), null);
    const site = judgmentCorrelate(j, 0, 0)!;
    assert.deepEqual([site.relation, site.position, site.sources, site.size], ["", -1, p.rows.length, (o.grants ?? G_ROWS).length]);
    assert.equal(site.rows, op.value, "the operand Value of this instance, borrowed");
    assert.deepEqual(site.combinations, p.combinations, `${p.source} → ${p.target} combinations`);
    // The pointer list gives each successful i once.
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [...new Set(p.combinations.map(([i]) => i))]);
    // Its source read: the Ref, every row by i, every copy and each copy back.
    const read = correctionSource(k, row)!;
    assert.equal(letterAt(hex(correctionSourceRead(k, read).ref)), p.source);
    assert.equal(m.reads.indexOf(p.source), read, "source reads in first-need order");
    assert.ok(correctionSourceUses(k, read).includes(row));
    p.rows.forEach((x, i) => {
      const at = judgmentCorrelatePointer(j, 0, 0, i);
      assert.deepEqual([pairHex(at.key), at.group, at.hits], [keyPair(x.key), x.group, x.hits], `${p.source} → ${p.target} row ${i}`);
      tested += x.group.length;
      const copies = correctionSourceContributors(k, read, i);
      assert.equal(copies.length, x.copies);
      for (const { demand, row: local } of copies) {
        assert.deepEqual(correctionSourceRow(k, demand, local), { read, row: i });
        const by = correctionSourceReadOf(k, demand);
        assert.equal(by.read, read);
      }
    });
    assert.throws(() => judgmentCorrelatePointer(j, 0, 0, p.rows.length), RangeError);
    // Every grant row j and its F key, hit or never looked up.
    (o.grants ?? [0, 1, 2, 3, 4, 5, 6]).forEach((g, jj) => {
      const r = judgmentCorrelateRow(j, 0, 0, jj);
      assert.equal(pairHex(r.key), keyPair(letterAt(G_ROWS[g]![2])));
    });
    assert.equal(judgmentSite(j, 0, 0).matched, p.disposition === "suppress");
  });
  assert.equal(tested, m.tested);
}

describe("§22: the original runs, both roles and both slot orders", () => {
  for (const role of ROLES) {
    for (const S of ["LR", "RL"] as const) {
      test(`${role}, u = ${S}: outputs, visits, reads, keys, groups, hits and copies by the hand model`, () => {
        const o: AccordRun = { role, S };
        const m = model(o);
        checkRun(ranOf(o), m, o);
      });
    }
  }

  test("the hand model states §22's findings: c → b disputes; uses: c suppresses a; quotes: (3,3) and (3,4) act", () => {
    const u = model({ role: "uses" });
    const cb = u.pairs.find((p) => p.source === "c" && p.target === "b")!;
    // Row 0 names a and finds grant 6 (names a); row 1 names b and finds grant 5 (lacks K).
    assert.deepEqual(cb.rows.map((r) => [r.key, r.group, r.hits]), [["a", [6], []], ["b", [5], []]]);
    assert.equal(cb.disposition, "dispute");
    const af = u.pairs.find((p) => p.source === "a")!;
    assert.deepEqual(af.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
    assert.deepEqual([u.stands.a, u.stands.f, u.effective[0]], [false, true, false]);
    const q = model({ role: "quotes" });
    assert.deepEqual(q.pairs.find((p) => p.source === "a")!.combinations, [[3, 3], [3, 4]]);
    assert.deepEqual([q.stands.a, q.stands.f], [true, false]);
    // Decisions rows in encounter order under quotes: 4, 0, 3, 2, 1 (discovery §20).
    assert.deepEqual(decisionRows(q), [4, 0, 3, 2, 1]);
    // Under uses the rows of discovery §19: 3, 0, 4, 2, 1.
    assert.deepEqual(decisionRows(u), [3, 0, 4, 2, 1]);
  });

  test("source misses: L's pointers(b) and pointers(d), R's pointers(c), each a completed miss in S order", () => {
    const run = ranOf();
    const step = runCorrection(run, 0, 0);
    assert.ok(step.executed);
    const k = step.correction;
    // Reads a, b, c, d; demands 2i (L) and 2i + 1 (R). L holds a, c; R holds a, b, d.
    assert.deepEqual(correctionSourceMisses(k), [2, 5, 6]);
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((dm) => correctionSourceReadOf(k, dm).name), ["L", "R", "L", "R", "L", "R", "L", "R"]);
  });

  test("returned lists are fresh copies; a judgment's accessors refuse a bad position", () => {
    const run = ranOf();
    const step = runCorrection(run, 0, 0);
    assert.ok(step.executed);
    const j = correctionJudgment(step.correction, decisionRows(model())[0]!)!;
    const site = judgmentCorrelate(j, 0, 0)!;
    site.combinations.length = 0;
    assert.equal(judgmentCorrelate(j, 0, 0)!.combinations.length, 4);
    const row = judgmentCorrelatePointer(j, 0, 0, 0);
    row.hits.push(99);
    assert.deepEqual(judgmentCorrelatePointer(j, 0, 0, 0).hits, [3, 4]);
    assert.throws(() => judgmentCorrelate(j, 0, 1), RangeError);
    assert.throws(() => judgmentCorrelateRow(j, 0, 0, 7), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// The calculation on each Basis

/** Check a calculated Basis against the hand model: every pair's site, rows, copies and stores. */
function checkCalculation(basis: string, m: Model, o: AccordRun, program = ACCORD): void {
  const calc = calculated(basis, graphOf(program, []));
  const k = calculationCorrection(calc, 0);
  assert.equal(k.pairs, 5);
  assert.deepEqual(k.operands.slice(2), [{ kind: "parameter", parameter: 2 }]);
  m.pairs.forEach((p, e) => {
    const pair = calculationPair(calc, 0, e);
    assert.deepEqual([letterAt(hex(pair.source)), letterAt(hex(pair.target)), pair.disposition, pair.effective],
      [p.source, p.target, p.disposition, m.effective[e]]);
    assert.equal(pair.decision, decisionRows(m)[e]);
    assert.equal(calculationExists(calc, 0, e, 0, 0), null);
    const site = calculationCorrelate(calc, 0, e, 0, 0)!;
    assert.deepEqual([site.operand, site.link, site.sources, site.size], [2, { kind: "parameter", parameter: 2 }, p.rows.length, (o.grants ?? G_ROWS).length]);
    assert.equal(pairHex(site.rows), grantsHex(o.grants));
    assert.equal(site.read, pair.sourceRead);
    assert.deepEqual(site.combinations, p.combinations);
    assert.deepEqual(site.pointers, [...new Set(p.combinations.map(([i]) => i))]);
    const read = calculationSourceRead(calc, 0, site.read);
    assert.equal(letterAt(hex(read.ref)), p.source);
    assert.ok(read.pairs.includes(e));
    p.rows.forEach((x, i) => {
      const at = calculationCorrelatePointer(calc, 0, e, 0, 0, i);
      assert.deepEqual([pairHex(at.key), at.group, at.hits], [keyPair(x.key), x.group, x.hits]);
      const copies = calculationSourceRow(calc, 0, site.read, i).contributors;
      assert.equal(copies.length, x.copies);
      for (const { use, row } of copies) {
        assert.deepEqual(calculationSourceContributor(calc, use, row), { correction: 0, read: site.read, unionRow: i });
        assert.equal(calculationSourceUse(calc, use).read, site.read);
      }
    });
    (o.grants ?? [0, 1, 2, 3, 4, 5, 6]).forEach((g, jj) => {
      assert.equal(pairHex(calculationCorrelateRow(calc, 0, e, 0, 0, jj).key), keyPair(letterAt(G_ROWS[g]![2])));
    });
    assert.throws(() => calculationCorrelatePointer(calc, 0, e, 0, 0, p.rows.length), RangeError);
  });
}

describe("§22: the calculated Basis of each role traces every hit to its operand, read and copies", () => {
  for (const role of ROLES) {
    test(`${role}: the conditional calculation agrees with the hand model; the report verifies with routes closed`, () => {
      const o: AccordRun = { role };
      const x = items(o);
      checkCalculation(x.basis, model(o), o);
      const v = verifyAccord(claimOfItems(x), o);
      assert.equal(v.r.ok, true);
      // Every one of the 28 listed positions is answered once.
      assert.deepEqual([...answersOf(v.log)].sort((p, q) => p - q), Array.from({ length: 28 }, (_, i) => i));
    });
  }
});

// ---------------------------------------------------------------------------------------------
// What changes when a copy disappears?

/** Delete the first row of the response of Basis table entries `ks`. */
function dropFirstRow(basis: string, ks: readonly number[]): string {
  const top = arrayItems(basis);
  const table = arrayItems(top[9]!).map((entry, i) => {
    if (!ks.includes(i)) return entry;
    const e = arrayItems(entry);
    // The response pair: its type, then its rows in typed order.
    const [type, rows] = arrayItems(e[5]!) as [string, string];
    e[5] = ar(type, ar(...arrayItems(rows).slice(1)));
    return ar(...e);
  });
  top[9] = ar(...table);
  return ar(...top);
}

describe("§22: what changes when a copy disappears?", () => {
  test("entries 12 and 26 answer pointers(a) at L and R", () => {
    const table = arrayItems(arrayItems(items().basis)[9]!);
    for (const [k, name] of [[12, "L"], [26, "R"]] as const) {
      const e = arrayItems(table[k]!);
      assert.deepEqual([textOf(e[0]!), textOf(e[1]!)], [name, "pointers"]);
      assert.equal(e[2], ar(ar("0e", ar(ar(tx("ref"), "06"))), ar(bs(a))), "the key pair {ref a}");
    }
  });

  test("edited entry 12, then 12 and 26: published Basis and Replay digests; both calculations pass with the stated hits and copies", () => {
    const x = items();
    const graph = graphOf(ACCORD, []);
    for (const [label, ks] of [["12", [12]], ["12 and 26", [12, 26]]] as const) {
      const basis = dropFirstRow(x.basis, ks);
      const replay = ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(x.evaluation)), bs(sha(basis)));
      assert.deepEqual(sized(basis), COPY_EDITS[label].basis, label);
      assert.equal(sha(replay), COPY_EDITS[label].replay, label);
      const calc = calculated(basis, graph);
      const site = calculationCorrelate(calc, 0, 0, 0, 0)!;
      const read = site.read;
      const stores = (i: number) => calculationSourceRow(calc, 0, read, i).contributors.map(({ use }) => calculationSourceUse(calc, use).member);
      if (ks.length === 1) {
        // L lost position 0: (0,3) and (0,4) lead only to R (slot position 1); row 1's two hits lead to both.
        assert.deepEqual(site.combinations, [[0, 3], [0, 4], [1, 3], [1, 4]]);
        assert.deepEqual([stores(0), stores(1)], [[1], [0, 1]]);
      } else {
        // Both lost it: authored position 1 alone witnesses a → f, now at row 0, with both copies.
        assert.deepEqual(site.combinations, [[0, 3], [0, 4]]);
        assert.deepEqual(stores(0), [0, 1]);
        const pointer = arrayItems(arrayItems(standalone(calculationSourceRow(calc, 0, read, 0).pointer))[4]!);
        assert.equal(pointer[1], ar("01", "01"), "authored position 1, the Number 1/1");
      }
      // Neither changed report verifies with the original evidence.
      assert.equal(verifyAccord(claimOf(x.evaluation, basis, x.invocation)).r.ok, false, label);
    }
  });
});

describe("§22: withhold each source entry in turn", () => {
  test("each of the eight pointers answers withheld (the commitment kept): the claim fails to verify; a fresh run is incomplete at instructions[0]", () => {
    const x = items();
    for (const [name, h] of [["L", L0], ["R", R0]] as const) {
      for (const letter of ["a", "b", "c", "d"]) {
        // Three of these are completed misses (L's b and d, R's c): withholding an empty answer counts too.
        const vary = (s: Record<string, Store>) => withhold(s[name]!, qPtr(h, REF[letter]!), pointersAt(h, letter).resp, pointersAt(h, letter).bodies);
        assert.equal(verifyAccord(claimOfItems(x), { vary }).r.ok, false, `${name} pointers(${letter}) verify`);
        assert.equal(refusal(accordRun({ vary }).r.outcome), 'incomplete [["instructions",0]]', `${name} pointers(${letter}) fresh`);
      }
    }
  });
});

describe("§22: Basis edits and stale results", () => {
  const ARGS = 6;
  const TABLE = 9;
  const OUTPUTS = 10;
  const edit = (basis: string, k: number, g: (item: string) => string) => {
    const it = arrayItems(basis);
    it[k] = g(it[k]!);
    return ar(...it);
  };
  test("drop a source entry, omit each demanded argument, change grants or role against stale results, substitute a wrong result", () => {
    const graph = graphOf(ACCORD, []);
    const x = items();
    assert.equal(stage(x.basis, graph), "pass");
    // Each pointers entry (10–13, 24–27) dropped: the source read misses its triple.
    const table = arrayItems(arrayItems(x.basis)[TABLE]!);
    for (const k of [10, 11, 12, 13, 24, 25, 26, 27]) {
      assert.equal(stage(edit(x.basis, TABLE, () => ar(...table.filter((_, i) => i !== k))), graph), "fail", `drop entry ${k}`);
    }
    // Omit each of the five demanded arguments: 4.11 refuses.
    for (let i = 0; i < 5; i += 1) {
      assert.equal(stage(edit(x.basis, ARGS, (args) => ar(...arrayItems(args).filter((_, j) => j !== i))), graph), "inputs", `omit ${i}`);
    }
    // Role quotes against the uses results: wrong. Grants without 3 against them: still right (a keeps
    // the hits (0,4) and (1,4); c suppresses a either way), so the calculation passes at another digest.
    const withArg = (i: number, v: string) => edit(x.basis, ARGS, (args) => ar(...arrayItems(args).map((e, j) => (j === i ? ar(arrayItems(e)[0]!, v) : e))));
    assert.equal(stage(withArg(4, ar("02", tx("quotes"))), graph), "fail");
    const fewer = withArg(2, grantsHex([0, 1, 2, 4, 5, 6]));
    assert.equal(stage(fewer, graph), "pass");
    assert.equal(verifyAccord(claimOf(x.evaluation, fewer, x.invocation)).r.ok, false, "a changed Basis is no evidence");
    // Without grant 6 c disputes a; a's suppression of f now acts: the claimed results are false.
    assert.equal(stage(withArg(2, grantsHex([0, 1, 2, 3, 4, 5])), graph), "fail");
    // The quotes results in the uses Basis.
    const q = items({ role: "quotes" });
    const stale = edit(edit(x.basis, OUTPUTS, () => arrayItems(q.basis)[OUTPUTS]!), OUTPUTS + 1, () => arrayItems(q.basis)[OUTPUTS + 1]!);
    assert.equal(stage(stale, graph), "fail");
    // A wrong result alone: the candidates of the run without grant 6 (c disputes a), which decode.
    const wrong = items({ grants: [0, 1, 2, 3, 4, 5] });
    assert.notEqual(arrayItems(wrong.basis)[OUTPUTS + 1], arrayItems(x.basis)[OUTPUTS + 1]);
    assert.equal(stage(edit(x.basis, OUTPUTS + 1, () => arrayItems(wrong.basis)[OUTPUTS + 1]!), graph), "fail");
    // Its own Basis passes: the claimed decisions are never trusted, only recalculated.
    assert.equal(stage(wrong.basis, graph), "pass");
  });
});
