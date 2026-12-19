// Slice 3.54 (docs/alg2/3-54-call-items.md), evidence 4: work and stops of §32's full example on the
// run path and on the calculation of its Basis, the inspection cost of every value argument, the row
// guard and the comparison controls.
//
// Hand figures for the full example (mask 7, x = K, y = L, flip false, idle = z = J).
//   Instances: the root, a's Desk, its Card, b's Desk, its Card: 5. Executed instructions: a, b,
//   cross, pairs and board at the root, emit in each Desk, panel and log in each Card: 11. Calls 4.
//   Relation arguments: offers in each of the four calls: 4. Value arguments: five in each root
//   call and three in each emit: 16.
//   Operand rows: each call charges its relation arguments, 3 offers each: 12. cross reads a.eligible
//   and b.eligible (3 + 3), pairs reads cross (9), board reads a.panels (1) and pairs (3): 6 + 9 + 4.
//   31 in all. Card's values instructions read no relation.
//   Shared result nodes: the join 172 as in Panel (3.53). board's type 11 and payload: the one
//   {K,L} row 1 + 1 + 3 + 7 + 4 = 16, with the Set node 1: 28. 200 in all.
//   Executed occurrences, value arguments: a is team Set[x,y,x] 4, flip 1, x 1, y 1, z 1: 8; b the
//   same with not(flip) 2: 9; each emit is team 1, trail if(flip, List, List) 1 + 1 + 4 = 6 and
//   reserve Set[z,z] 3: 10. Card's two values rows record{key: team} 2 and record{line: trail} 2: 4
//   each. cross 24 and pairs 90 as in Panel. board: the grouping key 7 on each of the three pairs
//   (21), and unique's value, line's value and its order term 7 each on the two pairs of the one
//   requested panel {K,L} (42): 63.
//   8 + 9 + 10 + 10 + 4 + 4 + 24 + 90 + 63 = 222.
//   Inspection of every value argument repeats the argument occurrences: 8 + 9 + 10 + 10 = 37.
//
// The comparison control. p and q are separately supplied equal Lists of 16,383 Bools. One
// ordinary equality of the two visits 16,384 components (the List and each item). The argument
// if(and-tree of 64 eq(p, q), Set(Bool, [true, false]), Set(Bool, [])) executes 64 × 3 + 63 + 1 + 3
// = 259 occurrences and visits 64 × 16,384 = 1,048,576 ordinary components, then the one merge of
// the Set compares two Bools: 1 more, drawn on the fresh Set allowance. An operation's shared
// comparison allowance of 1,048,576 would stop at that last visit.
//
// The Set controls. A List of 1,023 Bools has 1,024 components. Set(List(Bool), [p × 1,025]) merges
// 1,024 equal pairs: 1,024 × 1,024 = 1,048,576 components, exactly the allowance; 1,026 copies need
// 1,025 merges and stop. A record of two Sets of 513 copies needs 2 × 512 merges: 1,048,576 shared;
// 514 copies in the second stop.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { CalculationWork } from "../src/calculation.ts";
import { ProgramWork, runArgumentItems, runCall, type ProgramGraph, type RunProgramResult } from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, type ProgramLimits } from "../src/internal/program.ts";
import { ExpressionWork, setElement, type ItemInspection } from "../src/value.ts";
import { calculated, calculateLowered, inputsOf } from "./calculation-fixture.ts";
import { graphOf, refusal, value } from "./restrictions-helpers.ts";
import { itemsOf } from "./prefer-fixture.ts";
import { decl, opd, OK_T, program, standalone, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { ar, argsOf, CARD, CONVENE, conveneRun, DESK, EXAMPLE, sha, tx } from "./convene-fixture.ts";
import { calculationSide, runSide, type Side } from "./convene-sides.ts";

const fits = (r: RunProgramResult) => assert.ok(r.ok, `fits: ${refusal(r as never)}`);
const stops = (f: () => unknown) => assert.throws(f, ExecutionLimit);
const GRAPH = graphOf(CONVENE, [DESK, CARD]);
const run = (limits: Partial<ProgramLimits>, meter = new ProgramWork()): RunProgramResult =>
  runContextWith(GRAPH, argsOf(EXAMPLE), ["board"], null, [], [], [], () => true, meter, lowered({ ...PROGRAM_LIMITS, ...limits }));
const BASE = { operandRows: 31, resultNodes: 200, occurrences: 222 };
/** Value argument positions and occurrences of each call, in written order. */
const ARGS: { path: number[]; positions: number[]; occurrences: number[] }[] = [
  { path: [0], positions: [0, 2, 3, 4, 5], occurrences: [4, 1, 1, 1, 1] },
  { path: [2], positions: [0, 2, 3, 4, 5], occurrences: [4, 2, 1, 1, 1] },
  { path: [0, 0], positions: [0, 2, 3], occurrences: [1, 6, 3] },
  { path: [2, 0], positions: [0, 2, 3], occurrences: [1, 6, 3] },
];

describe("§32's full example: exact fits and one below, on both paths", () => {
  test("run: 31 operand rows, 200 shared result nodes, 222 occurrences fit; one below each stops; the instance, instruction, call and argument counts", () => {
    const m = new ProgramWork();
    const r = run(BASE, m);
    fits(r);
    assert.deepEqual([m.executedInstances, m.executed, m.relationArguments, m.valueArguments, m.operandRows, m.expressions.executed],
      [5, 11, 4, 16, 31, 222]);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => run({ [k]: BASE[k] - 1 }));
    assert.ok(r.ok);
    const s = runSide(r.run);
    // Each call's own occurrences: 8 at a, 9 at b, 10 at each emit; each Card's values rows 2 + 2.
    const calls = [[0, 0], [0, 2], [s.instance([0]), 0], [s.instance([2]), 0]].map(([x, k]) => {
      const c = runCall(r.run, x!, k!);
      assert.ok(c.executed);
      return c.occurrences;
    });
    assert.deepEqual(calls, [8, 9, 10, 10]);
    assert.deepEqual([s.operation(0, 3).resultNodes, s.summary(0, 5).resultNodes], [172, 28]);
  });
  test("calculation: the same figures from the Basis alone; one below each stops", () => {
    const inputs = inputsOf(itemsOf(conveneRun()).basis, GRAPH);
    const meter = new CalculationWork();
    assert.ok(calculateLowered(inputs, BASE, meter).ok);
    assert.deepEqual([meter.instances, meter.instructions, meter.calls, meter.relationArguments, meter.valueArguments, meter.expression.executed],
      [5, 11, 4, 4, 16, 222]);
    for (const k of Object.keys(BASE) as (keyof typeof BASE)[]) stops(() => calculateLowered(inputs, { ...BASE, [k]: BASE[k] - 1 }));
  });
});

/** Every value argument once on one meter, each preparation measured separately. */
function visit(s: Side, m: ExpressionWork): number[][] {
  return ARGS.map(({ path, positions }) => {
    const x = path.length === 1 ? 0 : s.instance([path[0]!]);
    const k = path.at(-1)!;
    return positions.map((j) => {
      const before = m.executed;
      assert.ok(s.items(x, k, j, m) !== null);
      return m.executed - before;
    });
  });
}

describe("the inspection cost of every value argument", () => {
  test("the brief's table on a reused meter: 37 occurrences on execution and on the Basis; the run and calculation meters do not move; skipped calls cost zero", () => {
    const p = conveneRun();
    assert.ok(p.r.outcome.ok);
    const work = new CalculationWork();
    const calc = calculated(itemsOf(p).basis, GRAPH, work);
    const ordinary = () => JSON.stringify([p.meter.produce.root.program, work]);
    const original = ordinary();
    for (const s of [runSide(p.r.outcome.run), calculationSide(calc)]) {
      const m = new ExpressionWork();
      assert.deepEqual(visit(s, m), ARGS.map((a) => a.occurrences), s.name);
      assert.equal(m.executed, 37, s.name);
      // park: valid coordinates, no preparation and no charge.
      const before = JSON.stringify(m.toJSON());
      for (const j of [0, 2, 3, 4, 5]) assert.equal(s.items(0, 1, j, m), null);
      assert.equal(JSON.stringify(m.toJSON()), before, s.name);
      assert.equal(ordinary(), original, s.name);
    }
  });

  test("row guard: no preparation reads a relation row, through the origin or a bound Value alias; the guard trips on an intentional read; alternating parents", (t) => {
    // Guard every frozen array of arrays at its origin: relation payloads (offers, panels, notes
    // and every computed relation) and record payloads whose first field is an array. Value
    // arguments here are Keys, Bools and Sets or Lists of Keys: none of them is guarded.
    let armed = false;
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      if (!Array.isArray(v) || !Array.isArray(v[0])) return freeze(v);
      return new Proxy(freeze(v), {
        get(target, key) {
          if (armed && typeof key === "string" && key !== "length") throw new Error(`read row table [${key}]`);
          return Reflect.get(target, key);
        },
      });
    });
    let sides: Side[];
    try {
      const p = conveneRun();
      assert.ok(p.r.outcome.ok);
      sides = [runSide(p.r.outcome.run), calculationSide(calculated(itemsOf(p).basis, GRAPH))];
    } finally {
      guard.mock.restore();
    }
    for (const s of sides) {
      const offers = s.call(0, 0)!.arguments[1]!;
      armed = true;
      try {
        // The guard trips on the origin and on each alias.
        assert.throws(() => setElement(offers, 0), /read row table/, `${s.name}: the guard must intercept a real row read`);
        assert.throws(() => setElement(s.param(s.instance([0]), 1)!, 0), /read row table/, s.name);
        assert.throws(() => setElement(s.call(0, 0)!.ports[0]!, 0), /read row table/, s.name);
        const m = new ExpressionWork();
        assert.equal(visit(s, m).flat().reduce((a, b) => a + b), 37, s.name);
        // The same nested instruction in alternating parent instances.
        const [da, db] = [s.instance([0]), s.instance([2])];
        for (let i = 0; i < 4; i += 1) {
          const x = i % 2 === 0 ? da : db;
          const trail = s.items(x, 0, 2)!;
          assert.deepEqual([trail.site(0).reached, trail.site(1).reached], x === da ? [false, true] : [true, false], `${s.name} ${i}`);
          assert.equal(s.items(x, 0, 0)!.count, 0);
        }
      } finally {
        armed = false;
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Comparison controls

const BOOLS_T = ar("0c", "00");
const CHILD_RELATION = decl.param("r", "relation", OK_T);
const child = (type: string) => program({
  params: [decl.param("s", "value", type), CHILD_RELATION],
  outputs: [decl.out("keep", OK_T, opd("r"))],
});
const parent = (type: string, values: readonly string[], expression: string) => {
  const c = child(type);
  return {
    child: c,
    parent: program({
      params: [...values, CHILD_RELATION],
      imports: [imp("c", sha(c), iface([decl.param("s", "value", type), CHILD_RELATION], [], [port("keep", OK_T)]))],
      instructions: [decl.ins("call", call("c", [arg("s", "value", expression), arg("r", "relation", opd("r"))], [], ["keep"]))],
      outputs: [decl.out("keep", OK_T, opd("call", "keep"))],
    }),
  };
};
const bools = (n: number) => value(standalone(BOOLS_T, ar(...Array<string>(n).fill("f4"))));
const EMPTY = value(standalone(OK_T, ar()));
const runProbe = (pc: { child: string; parent: string }, args: [string, ReturnType<typeof value>][]): RunProgramResult =>
  runContextWith(graphOf(pc.parent, [pc.child]), [...args, ["r", EMPTY]], ["keep"], null, [], [], [], () => true, new ProgramWork(), lowered({ ...PROGRAM_LIMITS }));
const setOf = (type: string, items: readonly string[]) => ar(tx("set"), type, ar(...items));

describe("comparison controls", () => {
  test("64 equalities of two supplied Lists of 16,383 Bools, then Set(Bool, [true, false]): 259 occurrences, 1,048,577 component visits; the ordinary visits draw on no allowance", () => {
    let tree: string[] = Array.from({ length: 64 }, () => X.bin("eq", X.param("p"), X.param("q")));
    while (tree.length > 1) {
      const next: string[] = [];
      for (let i = 0; i < tree.length; i += 2) next.push(X.bin("and", tree[i]!, tree[i + 1]!));
      tree = next;
    }
    const BSET = ar("0d", "00");
    const expression = X.if(tree[0]!, setOf("00", [X.literal("00", "f5"), X.literal("00", "f4")]), setOf("00", []));
    const pc = parent(BSET, [decl.param("p", "value", BOOLS_T), decl.param("q", "value", BOOLS_T)], expression);
    const r = runProbe(pc, [["p", bools(16_383)], ["q", bools(16_383)]]);
    fits(r);
    assert.ok(r.ok);
    const m = new ExpressionWork();
    const ins = runArgumentItems(r.run, 0, 0, 0, m)!;
    assert.equal(m.executed, 259);
    assert.equal(m.values.components, 64 * 16_384 + 1);
    assert.deepEqual([ins.count, ins.site(0).reached, ins.site(0).elements, ins.site(1).reached], [2, true, 2, false]);
    assert.deepEqual(ins.elements(0), [1, 0]);
  });

  test("a Set of 1,025 copies of a List of 1,023 Bools fits exactly, again and again on one meter; 1,026 copies stop the run", () => {
    const SET_T = ar("0d", BOOLS_T);
    const copies = (n: number) => setOf(BOOLS_T, Array<string>(n).fill(X.param("p")));
    const ok = runProbe(parent(SET_T, [decl.param("p", "value", BOOLS_T)], copies(1_025)), [["p", bools(1_023)]]);
    fits(ok);
    assert.ok(ok.ok);
    const m = new ExpressionWork();
    for (let i = 1; i <= 3; i += 1) {
      const ins: ItemInspection<"call"> = runArgumentItems(ok.run, 0, 0, 0, m)!;
      assert.equal(ins.items(0, 0).length, 1_025);
      assert.equal(m.values.components, i * 1_024 * 1_024);
    }
    stops(() => runProbe(parent(SET_T, [decl.param("p", "value", BOOLS_T)], copies(1_026)), [["p", bools(1_023)]]));
  });

  test("one record argument with two Sets of 513 copies shares one allowance and fits; one more copy in the second stops", () => {
    const SET_T = ar("0d", BOOLS_T);
    const REC_T = ar("0e", ar(ar(tx("a"), SET_T), ar(tx("b"), SET_T)));
    const copies = (n: number) => setOf(BOOLS_T, Array<string>(n).fill(X.param("p")));
    const both = (a: number, b: number) => parent(REC_T, [decl.param("p", "value", BOOLS_T)], X.record(["a", copies(a)], ["b", copies(b)]));
    const ok = runProbe(both(513, 513), [["p", bools(1_023)]]);
    fits(ok);
    assert.ok(ok.ok);
    const m = new ExpressionWork();
    const ins = runArgumentItems(ok.run, 0, 0, 0, m)!;
    assert.deepEqual([ins.count, ins.site(0).path, ins.site(1).path], [2, [1, 0, 1], [1, 1, 1]]);
    assert.equal(m.values.components, 1_048_576);
    stops(() => runProbe(both(513, 514), [["p", bools(1_023)]]));
  });
});
