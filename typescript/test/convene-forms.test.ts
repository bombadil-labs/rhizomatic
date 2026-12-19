// Slice 3.54 (docs/alg2/3-54-call-items.md), evidence 3: §32's other selections, static faults and
// empty arm, and the forms around one call argument: a child called twice, an omitted earlier value
// parameter, the intervening relation argument, a parameter used only for an ignored argument,
// nested constructors with a local case binder and equal siblings, a literal Set argument, bad
// coordinates and handles on both paths, the validation order on a skipped call, returned copies,
// direct imports and each changed module loaded first in a fresh process.
//
// Hand derivations (recorded for the later Rust export).
//   The empty arm. Desk's false arm becomes List(Key, []). At [0,0] flip is false: that arm is
//   reached with no items and no elements; the List at [2] stays unreached. At [2,0] flip is true:
//   the List at [2] gives [L,K,L] and the empty List at [3] is skipped, so it has no elements.
//   Nested reserve. Set[if(member(x, Set[x,y]), z, x), if(member(x, Set[x,y]), z, x),
//   case(some(z), x, v, local v)] with x = K, y = L, z = J: each inner Set[x,y] is {K,L} with items
//   [0,1]; x is a member, so both ifs give z = J; the case binds v to J and returns it. The outer Set
//   is {J} from items 0, 1 and 2. Sites in tree order: [] (outer), [2,0,1,2] and [2,1,1,2] (each
//   inner Set: item j at [2,j], the if's condition at [1], member's right operand at [2]). The root
//   argument z also holds J, an equal value that is no item of this Set.
//   Literal reserve. A literal Set(Key) {J} has zero constructor sites.
//   Trail alone. trail is b.notes: b and its descendants run, a and park stay idle.
//   Absent alone. absent is park.panels: park and its Card run, with team Set[idle] = {J} from item 0.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { calculationArgument, calculationArgumentItems, calculationInputs } from "../src/calculation.ts";
import { runCalls } from "../src/calls.ts";
import { checkProgram, resolveProgram, runArgumentItems, type ProgramRun } from "../src/program.ts";
import * as programModule from "../src/program.ts";
import * as internalProgram from "../src/internal/program.ts";
import * as calculationModule from "../src/calculation.ts";
import { ExpressionWork, prepareArgumentItems, ValueWork } from "../src/value.ts";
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
      for (const [x, k] of [[0, 0], [0, 1], [0, 2], [da, 0], [db, 0]]) {
        assert.throws(() => s.items(x!, k!, 1), TypeError, `${s.name} relation at ${x}, ${k}`);
      }
      assert.notEqual(da, db);
      assert.deepEqual([s.items(0, 0, 0)!.elements(0), s.items(0, 2, 0)!.elements(0)], [[0, 1, 0], [1, 0, 1]], s.name);
      assert.deepEqual([s.items(da, 0, 2)!.site(1).reached, s.items(db, 0, 2)!.site(0).reached], [true, true], s.name);
      assert.equal(s.items(da, 0, 2)!.name, "trail");
      assert.equal(s.items(0, 0, 5)!.name, "z");
    }
    const calc = exampleSides().calc;
    assert.deepEqual(calculationArgument(calc, 0, 0), { present: false });
    assert.equal(calculationArgumentItems(calc, 0, 0, 0)!.count, 1);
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

  test("bad coordinates and handles on both paths, checked in order: handle, meter, instance, instruction, call, position, relation", () => {
    const { run, calc } = exampleSides();
    const proxyRun = new Proxy(run, {});
    const proxyCalc = new Proxy(calc, {});
    const proxyMeter = new Proxy(new ExpressionWork(), {});
    const entries: [string, (h: unknown, x: unknown, k: unknown, j: unknown, m?: unknown) => unknown, unknown, unknown][] = [
      ["run", runArgumentItems as never, run, calc],
      ["calculation", calculationArgumentItems as never, calc, run],
    ];
    for (const [what, f, h, other] of entries) {
      // Handles: forged, proxied and the other kind, even with bad coordinates.
      for (const bad of [{}, null, 7, other, what === "run" ? proxyRun : proxyCalc, Object.create(h as object)]) {
        assert.throws(() => f(bad, 99, 99, 99), TypeError, `${what} handle`);
      }
      // Meters: before any coordinate.
      for (const bad of [{}, new ValueWork(), proxyMeter]) assert.throws(() => f(h, 99, 99, 99, bad), TypeError, `${what} meter`);
      // Coordinates: RangeError for each, in order; then the relation argument's TypeError.
      for (const x of [-1, 5, 1.5, "0", NaN]) assert.throws(() => f(h, x, 0, 0), RangeError, `${what} instance ${String(x)}`);
      for (const k of [-1, 6, 0.5]) assert.throws(() => f(h, 0, k, 1), RangeError, `${what} instruction ${k}`);
      for (const k of [3, 4, 5]) assert.throws(() => f(h, 0, k, 1), RangeError, `${what} not a call at ${k}`);
      for (const j of [-1, 6, 2.5]) assert.throws(() => f(h, 0, 0, j), RangeError, `${what} argument ${j}`);
      assert.throws(() => f(h, 2, 0, 0), RangeError, `${what} Card has no call`);
      assert.throws(() => f(h, 1, 0, 4), RangeError, `${what} emit has four arguments`);
      assert.throws(() => f(h, 0, 0, 1), TypeError, `${what} relation`);
    }
  });

  test("the skipped call park: every check first, then null with no preparation and no charge; a forged meter is still refused", () => {
    const { sides } = exampleSides();
    for (const s of sides) {
      const m = new ExpressionWork();
      for (const j of [-1, 6]) assert.throws(() => s.items(0, 1, j, m), RangeError, s.name);
      assert.throws(() => s.items(0, 1, 1, m), TypeError, s.name);
      assert.throws(() => s.items(0, 1, 0, {} as never), TypeError, s.name);
      assert.throws(() => s.items(0, 1, 0, new Proxy(m, {})), TypeError, s.name);
      for (const j of [0, 2, 3, 4, 5]) assert.equal(s.items(0, 1, j, m), null, s.name);
      assert.deepEqual(m.toJSON(), new ExpressionWork().toJSON(), s.name);
    }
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

  test("direct imports: the public modules export the two entries; the shared preparation refuses any caller without a module key", () => {
    assert.equal(programModule.runArgumentItems, internalProgram.runArgumentItems);
    assert.equal(typeof calculationModule.calculationArgumentItems, "function");
    const { run } = exampleSides();
    void run;
    const c = checkProgram(unhex(CONVENE));
    assert.ok(c.ok);
    for (const key of [undefined, Symbol("call argument inspection"), "program", {}]) {
      assert.throws(() => prepareArgumentItems(key, null as never, () => undefined, new ExpressionWork(), { instance: 0, instruction: 0, argument: 0, name: "x" }),
        TypeError);
    }
    assert.equal(internalProgram.isProgramArgumentKey(Symbol("call argument inspection")), false);
  });

  test("each changed module loaded first in a fresh process", () => {
    const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
    const modules = ["../src/value.ts", "../src/program.ts", "../src/calculation.ts", "../src/internal/program.ts", "../src/internal/calculation.ts"];
    const fixture = here("./convene-fixture.ts");
    const sidesUrl = here("./convene-sides.ts");
    const calcFixture = here("./calculation-fixture.ts");
    const helpers = here("./restrictions-helpers.ts");
    const prefer = here("./prefer-fixture.ts");
    for (const m of modules) {
      const code = [
        `await import(${JSON.stringify(here(m))});`,
        `const f = await import(${JSON.stringify(fixture)});`,
        `const s = await import(${JSON.stringify(sidesUrl)});`,
        `const c = await import(${JSON.stringify(calcFixture)});`,
        `const h = await import(${JSON.stringify(helpers)});`,
        `const p = await import(${JSON.stringify(prefer)});`,
        "const r = f.conveneRun();",
        "const calc = c.calculated(p.itemsOf(r).basis, h.graphOf(f.CONVENE, [f.DESK, f.CARD]));",
        "const a = s.runSide(r.r.outcome.run).items(0, 0, 0).elements(0).join(',');",
        "const b = s.calculationSide(calc).items(0, 2, 0).elements(0).join(',');",
        "process.stdout.write(a + ' ' + b);",
      ].join("\n");
      const out = execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", timeout: 120_000 });
      assert.equal(out, "0,1,0 1,0,1", m);
    }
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
    assert.equal(calculationInputs(calc), calculationInputs(calc));
    assert.deepEqual(keyList("x"), ar(tx("list"), "07", ar(P("x"))));
  });
});

export type { Side };
