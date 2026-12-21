// Slice 4.28 (docs/alg2/4-28-tolerance.md), evidence 3: the links behind each Answer row and each
// designated difference of vectors/alg2/replay.md §56, on execution and on the calculation of the
// Basis after its bytes travel, then the Set edit's two producers and the two changed Bases.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculationArgument } from "../src/calculation.ts";
import type { ProgramGraph } from "../src/program.ts";
import { inspectItems } from "../src/value.ts";
import { calculated, stage } from "./calculation-fixture.ts";
import { ar } from "./hand.ts";
import { itemsOf } from "./prefer-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { decidedByBasis } from "./reach-paths.ts";
import { pair, field } from "./result-fixture.ts";
import { arrayItems } from "./retain-fixture.ts";
import { enc, graphOf } from "./restrictions-helpers.ts";
import { numP, q } from "./tally-fixture.ts";
import {
  CHANGED, diffRelation, itemsBy, iWith, model, POLICIES, PROGRAMS, rawP, READINGS, relation, sha, SUPPLIED, toleranceRun, verifyTolerance,
  type Policy, type Question, type Raw, type Which,
} from "./tolerance-fixture.ts";
import { checkLinks, executed, recalculated, STEPS, trace, type Path } from "./tolerance-paths.ts";

const POLICY = Object.keys(POLICIES) as Policy[];
const WHICH = Object.keys(PROGRAMS) as Which[];
const GRAPHS = {} as Record<Which, ProgramGraph>;
const graph = (which: Which) => (GRAPHS[which] ??= graphOf(PROGRAMS[which], []));
function both(o: Question): Path[] {
  const p = toleranceRun(o);
  assert.ok(p.r.outcome.ok);
  // The calculation sees only the transported bytes.
  return [executed(p.r.outcome.run), recalculated(calculated(itemsOf(p).basis, graph(o.which ?? "original")))];
}

/** By hand from §56, each path from its start back to raw: shown, kept, diff, readings, opened, numeric, raw. */
const ANSWERS: Record<Policy, number[][]> = {
  Inclusive: [[0, 0, 1, 0, 0, 0, 0], [1, 1, 2, 1, 1, 1, 1], [2, 2, 4, 2, 2, 2, 2], [3, 3, 6, 7, 7, 7, 7]],
  Strict: [[0, 0, 2, 1, 1, 1, 1]],
};
/** Differences e, a, b, f, c, d, h, g: diff, readings, opened, numeric, raw. */
const DIFFERENCES = [4, 0, 1, 5, 2, 3, 7, 6].map((i, j) => [j, i, i, i, i]);
const DECISIONS: Record<Policy, boolean[]> = {
  Inclusive: [false, true, true, false, true, false, true, false],
  Strict: [false, false, true, false, false, false, false, false],
};

describe("§56: from each result back to the raw tuple", () => {
  for (const which of WHICH) {
    for (const policy of POLICY) {
      test(`${which}, ${policy}: every Answer row and every difference, both filters' decisions and every range, on both paths`, () => {
        const m = model(SUPPLIED, policy);
        assert.deepEqual([m.kept.decisions, m.numeric.decisions], [DECISIONS[policy], [true, true, true, true, true, true, true, true, false]]);
        for (const p of both({ which, policy })) {
          checkLinks(p, m);
          assert.deepEqual(m.shown.rows.map((_, j) => trace(p, m, STEPS.indexOf("shown"), j)), ANSWERS[policy], p.name);
          assert.deepEqual(m.diff.rows.map((_, j) => trace(p, m, STEPS.indexOf("diff"), j)), DIFFERENCES, p.name);
        }
      });
    }
  }
});

describe("§56: two producers of one element", () => {
  for (const policy of POLICY) {
    test(`${policy}: each Set has one element from items 0 and 1 and one expanded row; the original opens an Option with no constructor`, () => {
      const m = model(SUPPLIED, policy);
      for (const p of both({ which: "edit", policy })) {
        const op = p.ops[1]!;
        assert.equal(op.opens, "set", p.name);
        assert.equal(op.resultSize, 8, p.name);
        for (let i = 0; i < 8; i += 1) {
          const x = inspectItems(op, i);
          const number = arrayItems(m.opened.rows[i]!)[1]!;
          assert.deepEqual([x.count, x.site(0)], [1, { path: [], kind: "set", items: 2, reached: true, elements: 1 }], `${p.name} ${i}`);
          assert.equal(enc(x.collection(0)!), relation(ar("0d", "01"), [number]), `${p.name} ${i}`);
          assert.deepEqual([x.elements(0), x.element(0, 0), x.element(0, 1), x.items(0, 0)], [[0, 0], 0, 0, [0, 1]], `${p.name} ${i}`);
          assert.throws(() => x.items(0, 1), RangeError);
          assert.deepEqual(op.expansionRange(i), [i, i + 1], `${p.name} ${i}: one row`);
        }
      }
      for (const p of both({ policy })) {
        assert.equal(p.ops[1]!.opens, "option");
        for (let i = 0; i < 8; i += 1) assert.equal(inspectItems(p.ops[1]!, i).count, 0);
      }
    });
  }
});

describe("§56: changed Bases at fresh addresses", () => {
  const original: Question = { policy: "Inclusive" };
  const x = itemsBy(original);
  test("Changed: calculation binds and rejects Text 2 at i, follows its own links and succeeds", () => {
    const y = itemsBy({ ...original, supplied: CHANGED });
    assert.notEqual(sha(y.basis), sha(x.basis));
    const calc = calculated(y.basis, graph("original"));
    const m = model(CHANGED, "Inclusive");
    const raw = calculationArgument(calc, 0, 0);
    assert.ok(raw.present);
    assert.equal(enc(raw.value), m.raw.hex);
    const p = recalculated(calc);
    checkLinks(p, m);
    const numeric = p.ops[0]!;
    assert.equal(arrayItems(enc(numeric.inputRow(8)))[4], rawP(iWith("2")), "the received Text, not the original");
    const l = numeric.links();
    assert.ok(l.kind === "where");
    assert.deepEqual([l.decisions[8], l.kept.length], [false, 8]);
  });
  test("a received i that is a Number is eligible: with the original results its Basis fails, with its own results it adds a row", () => {
    const supplied: readonly Raw[] = [...READINGS, iWith(q(1))];
    const y = itemsBy({ ...original, supplied });
    const items = arrayItems(y.basis);
    const stale = ar(...items.slice(0, 10), ...arrayItems(x.basis).slice(10));
    assert.equal(stage(stale, graph("original")), "fail", "no earlier eligibility decision is reused");
    const m = model(supplied, "Inclusive");
    assert.equal(m.shown.rows.length, 5);
    checkLinks(recalculated(calculated(y.basis, graph("original"))), m);
  });
  test("f's ratio as Some(0) in the candidate result alone: calculation fails, and verification fails at the Basis", () => {
    const values = model(SUPPLIED, "Inclusive").diff.values;
    const rebuilt = (rows: typeof values) => ar(...arrayItems(x.basis).slice(0, 11), pair([field("differences", diffRelation(rows))]));
    assert.equal(rebuilt(values), x.basis, "the edit starts from the original bytes");
    const edited = rebuilt(values.map((d) => (d.id === "f" ? { ...d, relative: q(0) } : d)));
    // None is 80; Some(0) is 81 around the Number [0, 1].
    assert.equal(edited.length - x.basis.length, numP(q(0)).length);
    assert.equal(stage(x.basis, graph("original")), "pass");
    assert.equal(stage(edited, graph("original")), "fail");
    const claim = claimOf(x.evaluation, edited, x.invocation);
    assert.notEqual(sha(claim.replay), sha(x.replay));
    const v = verifyTolerance(claim, original);
    assert.deepEqual([v.r.ok, v.meter.executions, v.meter.assemblies], [false, 1, 3]);
    decidedByBasis(v.meter, x.evaluation, x.basis, edited);
  });
});
