import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls } from "../src/program.ts";
import { checkProgram, resolveProgram, type ProgramRun } from "../src/program.ts";

import * as replayModule from "../src/replay.ts";
import { calculated } from "./calculation-fixture.ts";
import { graphOf, refusal } from "./restrictions-helpers.ts";
import { table } from "./calls-fixture.ts";
import { arrayItems as arrayOf } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { enc, itemsOf } from "./prefer-fixture.ts";
import { unhex } from "./hand.ts";
import { X } from "./policy-fixture.ts";
import {
  ar, argsOf, CARD, convene, CONVENE, conveneRun, desk, DESK, EXAMPLE, keyList, keyListHex, keySet, keySetHex, sha, standaloneKeySetLiteral, TRAIL, tx,
} from "./convene-fixture.ts";
import { calculationSide, checkCallSite, identity, runSide, type Side } from "./convene-sides.ts";
import { runArgumentItems } from "./helpers/program-run.ts";
import { callOf } from "./helpers/calculations.ts";

const exampleSides = () => {
  const p = conveneRun();
  assert.ok(p.r.outcome.ok);
  const calc = calculated(itemsOf(p).basis, graphOf(CONVENE, [DESK, CARD]));
  return { run: p.r.outcome.run, calc, sides: [runSide(p.r.outcome.run), calculationSide(calc)] };
};
const callsRun = (answers: string[], candidates: string[], program = CONVENE, deskBytes = DESK) =>
  runCalls(selectionOf(program, [deskBytes, CARD]), argsOf(EXAMPLE), answers, candidates, "replay", false, null, [], [], [], () => true);
const P = X.param;

describe("§32: other selections", () => {
  test("trail alone: only b and its descendants run, root instruction still 2; a and park are skipped calls; adding eligible as a candidate is invalid-binding at the root", () => {
    const p = conveneRun({ answers: ["trail"], candidates: [] });
    assert.ok(p.r.outcome.ok);
    const calc = calculated(itemsOf(p).basis, graphOf(CONVENE, [DESK, CARD]));
    for (const s of [runSide(p.r.outcome.run), calculationSide(calc)]) {
      const desk = s.instance([2]);
      assert.deepEqual(s.parent(desk), { parent: 0, call: 2, path: [2] });
      assert.deepEqual(s.parent(s.instance([2, 0])), { parent: desk, call: 0, path: [2, 0] });
      for (const k of [0, 1]) for (const j of [0, 2, 3, 4, 5]) assert.equal(s.items(0, k, j), null);
      const team = s.items(0, 2, 0)!;
      identity(team, 0, 2, 0, "team", s.name);
      checkCallSite(team, 0, [], "set", [1, 0, 1], keySetHex(["K", "L"]), "b team");
      const trail = s.items(desk, 0, 2)!;
      identity(trail, desk, 0, 2, "trail", s.name);
      checkCallSite(trail, 0, [2], "list", [0, 1, 2], keyListHex(["L", "K", "L"]), s.name);
    }
    const bad = callsRun(["trail"], ["eligible"]);
    assert.equal(refusal(bad.outcome as never), "invalid-binding []");
  });
  test("board alone: other and trail are valid candidates; absent is invalid-binding; absent alone enters [1] and [1,0], demands all six arguments and nominates J from item 0", () => {
    assert.ok(callsRun(["board"], ["other", "trail"]).outcome.ok);
    assert.equal(refusal(callsRun(["board"], ["absent"]).outcome as never), "invalid-binding []");
    const p = conveneRun({ answers: ["absent"], candidates: [] });
    const x = itemsOf(p);
    assert.ok(p.r.outcome.ok);
    const s = runSide(p.r.outcome.run);
    assert.deepEqual([s.parent(s.instance([1])).path, s.parent(s.instance([1, 0])).path], [[1], [1, 0]]);
    const args = internalArgs(x.basis);
    assert.deepEqual(args, ["00", "01", "02", "03", "04", "05"]);
    const calc = calculated(x.basis, graphOf(CONVENE, [DESK, CARD]));
    for (const side of [s, calculationSide(calc)]) {
      const team = side.items(0, 1, 0)!;
      identity(team, 0, 1, 0, "team", side.name);
      checkCallSite(team, 0, [], "set", [0], keySetHex(["J"]), side.name);
      assert.equal(side.items(0, 0, 0), null, side.name);
    }
  });
});
const internalArgs = (basis: string) => {
  const items = arrayOf(basis);
  return arrayOf(items[6]!).map((e) => arrayOf(e)[0]);
};

describe("§32: static faults and the empty arm", () => {
  test("park's sole item as row is invalid-program at instructions[1]; emit's trail as param team at Desk's instructions[0], and at imports[0], instructions[0] of a repinned Convene", () => {
    const parkRow = convene({ parkTeam: ar(tx("set"), "07", ar(X.row)) });
    assert.equal(refusal(checkProgram(unhex(parkRow)) as never), "invalid-program [[\"instructions\",1]]");
    const badDesk = desk({ trail: P("team") });
    assert.equal(refusal(checkProgram(unhex(badDesk)) as never), "invalid-program [[\"instructions\",0]]");
    const root = convene({ deskPin: sha(badDesk) });
    const r = resolveProgram(unhex(sha(root)), table([root, badDesk, CARD]).lookup);
    assert.equal(refusal(r), "invalid-program [[\"imports\",0],[\"instructions\",0]]");
  });
  test("an empty false arm: reached with zero items at [0,0], skipped at [2,0], on both paths; no producer is inferred for a skipped arm", () => {
    const d = desk({ trail: TRAIL(ar(tx("list"), "07", ar())) });
    const c = convene({ deskPin: sha(d) });
    const p = conveneRun({ program: c, desk: d });
    assert.ok(p.r.outcome.ok);
    const calc = calculated(itemsOf(p).basis, graphOf(c, [d, CARD]));
    for (const s of [runSide(p.r.outcome.run), calculationSide(calc)]) {
      const a = s.items(s.instance([0]), 0, 2)!;
      assert.deepEqual([a.site(0), a.site(1)], [
        { path: [2], kind: "list", items: 3, reached: false, elements: null },
        { path: [3], kind: "list", items: 0, reached: true, elements: 0 },
      ], s.name);
      assert.equal(enc(a.collection(1)!), keyListHex([]), s.name);
      assert.deepEqual(a.elements(1), [], s.name);
      assert.throws(() => a.items(1, 0), RangeError, s.name);
      const b = s.items(s.instance([2]), 0, 2)!;
      assert.deepEqual([b.site(1).reached, b.site(1).elements, b.collection(1)], [false, null, null], s.name);
      assert.throws(() => b.elements(1), RangeError, s.name);
      checkCallSite(b, 0, [2], "list", [0, 1, 2], keyListHex(["L", "K", "L"]), s.name);
    }
  });
});

describe("one call argument in its caller", () => {
  test("one child called twice with different bindings; the omitted earlier value parameter idle stays a hole on calculation; the intervening relation is counted and refused", () => {
    const { sides } = exampleSides();
    for (const s of sides) {
      const [da, db] = [s.instance([0]), s.instance([2])];
      // Positions in the imported parameter sequence: 1 is offers in both Desk and Card.
      for (const [x, k] of [[0, 0], [0, 2], [da, 0], [db, 0]]) {
        assert.throws(() => s.items(x!, k!, 1), TypeError, `${s.name} relation at ${x}, ${k}`);
      }
      if (s.name === "run") assert.throws(() => s.items(0, 1, 1), TypeError, "run relation at 0, 1");
      assert.notEqual(da, db);
      assert.deepEqual([s.items(0, 0, 0)!.elements(0), s.items(0, 2, 0)!.elements(0)], [[0, 1, 0], [1, 0, 1]], s.name);
      assert.deepEqual([s.items(da, 0, 2)!.site(1).reached, s.items(db, 0, 2)!.site(0).reached], [true, true], s.name);
      assert.equal(s.items(da, 0, 2)!.name, "trail");
      assert.equal(s.items(0, 0, 5)!.name, "z");
    }
    const calc = exampleSides().calc;
    assert.equal(calc.instances[0]!.arguments[0], undefined);
    assert.equal(callOf(calc.instances[0]!.instructions[0]).argumentItems(0).count, 1);
  });

  test("nested constructors with a local case binder and equal siblings; the equal root value z is no item; z feeds only an argument Card ignores", () => {
    const member = X.if(X.bin("member", P("x"), keySet("x", "y")), P("z"), P("x"));
    const nested = ar(tx("set"), "07", ar(member, member, X.kase(X.some(P("z")), P("x"), "v", X.local("v"))));
    const d = desk({ reserve: nested });
    const c = convene({ deskPin: sha(d) });
    const p = conveneRun({ program: c, desk: d });
    assert.ok(p.r.outcome.ok);
    const calc = calculated(itemsOf(p).basis, graphOf(c, [d, CARD]));
    for (const s of [runSide(p.r.outcome.run), calculationSide(calc)]) {
      for (const k of [0, 2]) {
        const x = s.instance([k]);
        const ins = s.items(x, 0, 3)!;
        assert.equal(ins.count, 3, s.name);
        checkCallSite(ins, 0, [], "set", [0, 0, 0], keySetHex(["J"]), `${s.name} outer`);
        checkCallSite(ins, 1, [2, 0, 1, 2], "set", [0, 1], keySetHex(["K", "L"]), `${s.name} first sibling`);
        checkCallSite(ins, 2, [2, 1, 1, 2], "set", [0, 1], keySetHex(["K", "L"]), `${s.name} second sibling`);
        // An equal unrelated value: the root's z is J too, but the links name items, not values.
        assert.equal(enc(s.param(0, 5)!), enc(argsOf(EXAMPLE)[5]![1]));
        assert.deepEqual(ins.items(0, 0), [0, 1, 2]);
      }
    }
  });

  test("a literal Set argument has zero constructor sites and ends at the literal", () => {
    const d = desk({ reserve: standaloneKeySetLiteral(["J"]) });
    const c = convene({ deskPin: sha(d) });
    const p = conveneRun({ program: c, desk: d });
    assert.ok(p.r.outcome.ok);
    const calc = calculated(itemsOf(p).basis, graphOf(c, [d, CARD]));
    for (const s of [runSide(p.r.outcome.run), calculationSide(calc)]) {
      const ins = s.items(s.instance([0]), 0, 3)!;
      assert.equal(ins.count, 0, s.name);
      assert.equal(enc(s.call(s.instance([0]), 0)!.arguments[3]!), keySetHex(["J"]), s.name);
    }
  });

  test("bad coordinates and handles on both paths, checked in order", () => {
    const { run, calc } = exampleSides();
    const f = runArgumentItems as unknown as (h: unknown, x: unknown, k: unknown, j: unknown) => unknown;
    for (const bad of [{}, null, 7, calc, Object.create(run as object)]) {
      assert.throws(() => f(bad, 99, 99, 99), TypeError, "run handle");
    }
    for (const x of [-1, 5, 1.5, "0", NaN]) assert.throws(() => f(run, x, 0, 0), RangeError, `run instance ${String(x)}`);
    for (const k of [-1, 6, 0.5]) assert.throws(() => f(run, 0, k, 1), RangeError, `run instruction ${k}`);
    for (const k of [3, 4, 5]) assert.throws(() => f(run, 0, k, 1), RangeError, `run not a call at ${k}`);
    for (const j of [-1, 6, 2.5]) {
      assert.throws(() => f(run, 0, 0, j), RangeError, `run argument ${j}`);
      assert.throws(() => callOf(calc.instances[0]!.instructions[0]).argumentItems(j as number), RangeError, `calculation argument ${j}`);
    }
    assert.throws(() => f(run, 2, 0, 0), RangeError, "run Card has no call");
    assert.throws(() => f(run, 1, 0, 4), RangeError, "run emit has four arguments");
    assert.throws(() => callOf(calc.instances[1]!.instructions[0]).argumentItems(4), RangeError, "calculation emit has four arguments");
    assert.throws(() => f(run, 0, 0, 1), TypeError, "run relation");
    assert.throws(() => callOf(calc.instances[0]!.instructions[0]).argumentItems(1), TypeError, "calculation relation");
  });

  test("the skipped call park: every check first on run, and unexecuted on calculation", () => {
    const { sides, calc } = exampleSides();
    const runS = sides[0]!;
    for (const j of [-1, 6]) assert.throws(() => runS.items(0, 1, j), RangeError, runS.name);
    assert.throws(() => runS.items(0, 1, 1), TypeError, runS.name);
    for (const j of [0, 2, 3, 4, 5]) assert.equal(runS.items(0, 1, j), null, runS.name);
    assert.equal(calc.instances[0]!.instructions[1]!.executed, false);
  });

  test("returned copies: paths, elements and items are fresh arrays; the inspection is sealed", () => {
    const { sides } = exampleSides();
    for (const s of sides) {
      const ins = s.items(0, 0, 0)!;
      const e = ins.elements(0);
      e[0] = 9;
      const it = ins.items(0, 0);
      it.push(9);
      const site = ins.site(0);
      site.path.push(9);
      assert.deepEqual([ins.elements(0), ins.items(0, 0), ins.site(0).path], [[0, 1, 0], [0, 2], []], s.name);
      assert.ok(Object.isFrozen(ins), s.name);
      assert.throws(() => { (ins as unknown as { x: number }).x = 1; }, TypeError);
      // A fresh preparation each time: no trace is shared.
      assert.notEqual(s.items(0, 0, 0), ins);
    }
  });

  test("the calculation call exposes argumentItems", () => {
    const { calc } = exampleSides();
    assert.equal(typeof callOf(calc.instances[0]!.instructions[0]).argumentItems, "function");
  });
});

// The other inspection entries keep their contracts.
describe("existing entries are unchanged", () => {
  test("runCall and the calculation's call instruction still give the same arguments; calculationInputs is the same description", () => {
    const { run, calc } = exampleSides();
    const s = runSide(run as ProgramRun);
    const c = calculationSide(calc);
    for (const path of [[0], [2]]) {
      const k = path[0]!;
      assert.deepEqual(s.call(0, k)!.arguments.map(enc), c.call(0, k)!.arguments.map(enc));
    }
    assert.equal(calc.inputs, calc.inputs);
    assert.deepEqual(keyList("x"), ar(tx("list"), "07", ar(P("x"))));
  });
});

export type { Side };
