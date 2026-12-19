// Slice 3.54 (docs/alg2/3-54-call-items.md), evidence 1: Card, Desk and Convene of
// vectors/alg2/replay.md §32. Every argument value, constructor, item link, reached arm, trail
// producer, root parameter and positions octet comes from the hand model of ./convene-fixture.ts,
// written from §32 before any witness call (its header records the derivation); Answer and
// Candidates come from 3.53's hand model of Panel. The item digests, the level and change tables,
// the eight concatenations and the substituted Replay are the published figures. Each run is walked
// hop by hop on execution and again on the calculation of its own Basis after the items travel as
// bytes (./convene-sides.ts), and each report verifies offline at its own program and level only.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceRoot, type CallTrace } from "../src/calls.ts";
import { calculationInstruction } from "../src/calculation.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { runCall, runInstances, type ProgramGraph, type ProgramRun } from "../src/program.ts";
import { rootBindingBytes } from "../src/root.ts";
import { calculated, concatenation, stage } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { claimOfItems, enc, itemsOf, sized, type Items6 } from "./prefer-fixture.ts";
import { hd } from "./hand.ts";
import {
  ar, argsOf, bs, CARD, CARD_FILE, CONVENE, CONVENE_FILE, conveneModel, conveneRun, desk, DESK, DESK_FILE, EDITED, EXAMPLE, J, convene,
  keySet, keySetHex, PUBLISHED, sha, tx, verifyConvene, type Args, type Nominee,
} from "./convene-fixture.ts";
import { calculationSide, plansOf, positionsOf, runSide, type Plans } from "./convene-sides.ts";

const ITEMS = {
  answer: [206, "cc5db56f3e00e3aff310206b5049ea54302b7c75f5681d0e615f9c930fe56d00"],
  candidates: [654, "acdb944c81f735e8bc727d752bc8e0592df0c9efa30b73c60d2a2a5d829d2cac"],
  invocation: [662, "d9bb7a882db6974f53c45ac199f0a179dac35381dc0e497bb3733c4d6937d712"],
  evaluation: [76, "d4e6ad88fe4dddf7f9f0bdc9368656ec6e6830cc9f1d852604457a1532d39ba9"],
  basis: [1233, "b515f7c2f21f0a3e5565203af0f5f9c386967f12d7d3943d31d0e90f76db93a4"],
  replay: [98, "8ba96870f15805bf0719e17125dbeea56ee0c8fc4a60abab38af0078f9562978"],
} as const;
/** The four calls in entry order: path, octets and digest. */
const CALLS = [
  [[0], 678, "6dbd522e2216801a3c157f2b415dc8f47c8a802a60cb30e1cc866dae716e1d6b"],
  [[0, 0], 713, "fd5bee68246fa1493a1b7646fb90b82d5f34b43aa652c1fd40713247fbc6c7bb"],
  [[2], 678, "34c79b4aa8d1f9e6d025ef82e1c9d61414a2b76e6bd026d04e184628562e5a56"],
  [[2, 0], 713, "dda3993d33791686ffba64829d6edbe04beefe5a374c72194e19b047201f0e80"],
] as const;
const CHANGES = {
  flip: ["7babde34fb1e19a720f53be07c37ff332209bd2aca24db1e6824a1cc5ea32626", "fab3473be2b2d06f7f5ca3e9c488c7cd05aa695c14a36e49ba6d4bca040570fa"],
  idle: ["b515f7c2f21f0a3e5565203af0f5f9c386967f12d7d3943d31d0e90f76db93a4", "7de939c1ed7a072260ab87b3d9022af69d418f86183599ec377ce0e22cf8e00d"],
  z: ["aa5fbfa8864874c514285acde5af2f12820867396ae3dcd416c3870612b8e708", "18b46472060b1cf59b5e65d075ba8f28cd619bf5fcb8541f0652d5d3ffbcb9af"],
  edit: ["7b60666de9731cd930b13a3883c764ea647734037b21f2bea04117ca97d8b9d2", "e86412139a1329eb97b04270206db81415bcf69092536553a7010bf9feadbc77"],
} as const;
const SUBSTITUTED_REPLAY = "ab5a4e41c03523318894eecb6d96dce45dde3daff67625aaf16745d2e67ae9df";
const LEVELS = {
  answer: [662, "f29835e550abe3987b005af57560c643d76b3848cef54693e98dc4d61b6e7686", "13009e73006ee6f90c8ef50021392c91073258a19020838c1fe4103c8f03c392"],
  candidates: [666, "975e0a515c5fc7b443b5c288b6c1d86cfa9857c91cd4b25460fdc05968740686", "d3e36384cf0348ab48eecaad0d1af4c1f4ebf420a81d421b2a488c627629c5b8"],
  basis: [661, "8d51d9497b47cdc174a4af00b8364eb25826251947dccfa1dd9a2ae18b9d7fde", "9afad28f6d2d0acbd42cd99cb4f65bd284acfc3a0efe0783efda25eeada23fa5"],
  replay: [662, "d9bb7a882db6974f53c45ac199f0a179dac35381dc0e497bb3733c4d6937d712", "8ba96870f15805bf0719e17125dbeea56ee0c8fc4a60abab38af0078f9562978"],
} as const;
type Level = keyof typeof LEVELS;
const CONCATENATIONS = {
  answer: [6, 20352, "4052528d94249d43354ac45d2a33509bef619080f504a84b6a9dea0a88b1c7b3"],
  candidates: [24, 54784, "124def94ba4cf3bf5895743d1fbe8cdea190a3cafb04732b88df5bee2ea27a28"],
  invocation: [128, 61824, "8464e21fde3721c2fa3033394c331b6267e68f15161719c826f65e4de3f0d491"],
  evaluation: [128, 9728, "44b57473ed6a72120c00fa03ca6370fbf9f9426120ad8415af0e6ae8f6be45e7"],
  basis: [128, 105984, "02168e58f94f5498bc5a09f5704dffe282fb20f488ec99fc8dae5222a21f0d82"],
  replay: [128, 12544, "c2381500857b436b0cadb85c35c158983c36372080a536386b7a2bd3e54bc84d"],
  calls: [128, 255744, "405906ee7cdaf6a41e6ae5fe473a5ee82cc8bf6b875076aba4fea8d0ab5e9636"],
  positions: [10, 2304, "bec34b36a9c01483c3ee3a6d8d4a8d733b9289a3d41727711e6cfc30d3ded15e"],
} as const;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

const graphs = new Map<string, ProgramGraph>();
export const graphFor = (program: string, desk = DESK, card = CARD) => {
  const key = program + desk + card;
  let g = graphs.get(key);
  if (g === undefined) graphs.set(key, (g = graphOf(program, [desk, card])));
  return g;
};
const PLANS = plansOf();
const EDIT_PLANS = plansOf(EDITED);
const WRITTEN = { original: { a: ["x", "y", "x"], b: ["y", "x", "y"] }, edit: { a: ["y", "x", "y"], b: ["y", "x", "y"] } } as const;

/** The four call items of one execution at the replay level, with each immediate parent checked. */
function callsOf(a: Args, program = CONVENE, root?: string): { trace: CallTrace; run: ProgramRun; items: string[] } {
  const r = runCalls(selectionOf(program, [DESK, CARD]), argsOf(a), ["board"], ["eligible"], "replay", false, null, [], [], [], () => true);
  assert.ok(r.outcome.ok && r.diagnostic !== null);
  const t = r.diagnostic;
  assert.equal(traceEntries(t), 4);
  const items: string[] = [];
  const parents = [null, 0, null, 2];
  for (let i = 0; i < 4; i += 1) {
    const e = traceEntry(t, i);
    assert.deepEqual([e.parent, e.instruction, e.path], [parents[i], CALLS[i]![0].at(-1), [...CALLS[i]![0]]], `entry ${i}`);
    const item = hex(traceBytes(t, i));
    const fields = arrayItems(item);
    // Field 3 is the immediate caller's digest: the root invocation's, or the parent call item's.
    const parent = parents[i] === null ? (root ?? null) : hex(traceDigest(t, parents[i]!));
    if (parent !== null) assert.equal(fields[3], bs(parent), `entry ${i} parent`);
    assert.equal(fields[4], hd(0, e.instruction), `entry ${i} instruction`);
    assert.equal(sha(item), hex(traceDigest(t, i)));
    // The run instance of each entry: the entry order numbering of runInstance.
    assert.equal(traceInstance(t, i), i + 1);
    items.push(item);
  }
  return { trace: t, run: r.outcome.run, items };
}

/** One report: items, calls and the positions read twice from the actual links, each verified. */
function checkReport(a: Args, edited: boolean, n: string): Items6 & { calls: string; positions: string } {
  const program = edited ? EDITED : CONVENE;
  const plans: Plans = edited ? EDIT_PLANS : PLANS;
  const m = conveneModel(a, { edited });
  const p = conveneRun({ args: a, program });
  const x = itemsOf(p);
  assert.deepEqual([x.answer, x.candidates], [m.answer, m.candidates], `run ${n}`);
  assert.ok(p.r.outcome.ok);
  const run = p.r.outcome.run;
  assert.equal(runInstances(run), 5, n);
  assert.equal(runCall(run, 0, 1).executed, false, `${n} park is idle`);
  const written = edited ? WRITTEN.edit : WRITTEN.original;
  const onRun = positionsOf(runSide(run), plans, m, `run ${n}`, written);
  const calc = calculated(x.basis, graphFor(program));
  const onBasis = positionsOf(calculationSide(calc), plans, m, `Basis ${n}`, written);
  assert.deepEqual([onRun, onBasis], [m.positions, m.positions], `run ${n}`);
  const c = callsOf(a, program, sha(x.invocation));
  assert.equal(verifyConvene(claimOfItems(x), { args: a, program }).r.ok, true, `run ${n} verifies`);
  return { ...x, calls: c.items.join(""), positions: m.positions };
}

/** §32's run order: the original then the edit; (x, y); masks 0–7; flip false then true. */
const RUNS: { a: Args; edited: boolean }[] = [];
for (const edited of [false, true]) {
  for (const [x, y] of [["K", "L"], ["L", "K"], ["K", "K"], ["L", "L"]] as [Nominee, Nominee][]) {
    for (let mask = 0; mask < 8; mask += 1) for (const flip of [false, true]) RUNS.push({ a: { mask, x, y, flip, idle: "J", z: "J" }, edited });
  }
}

describe("§32: Card, Desk and Convene, rebuilt", () => {
  test("the notation encodes to exactly the three files and the edit, with the published octets and pins", () => {
    for (const [what, built, file] of [["card", CARD, CARD_FILE], ["desk", DESK, DESK_FILE], ["convene", CONVENE, CONVENE_FILE]] as const) {
      assert.equal(built, file, what);
      assert.deepEqual([built.length / 2, sha(built)], PUBLISHED[what], what);
    }
    assert.deepEqual([EDITED.length / 2, sha(EDITED)], PUBLISHED.edit);
    // The edit replaces a's team expression alone.
    assert.equal(EDITED.replace(keySet("y", "x", "y"), keySet("x", "y", "x")), CONVENE);
  });
  test("the hand model at the example: a's team links [0,1,0], b's [1,0,1], arms 3 and 2, reserve {J} from both items", () => {
    const m = conveneModel(EXAMPLE);
    assert.deepEqual([m.a.teamElements, m.b.teamElements, m.a.arm, m.b.arm], [[0, 1, 0], [1, 0, 1], 3, 2]);
    assert.deepEqual([m.a.trail, m.b.trail, m.a.reserve, m.a.reserveElements], [["K", "L", "K"], ["L", "K", "L"], ["J"], [0, 0]]);
    assert.equal(m.positions, "000100030001020000" + "010001020001020000");
    assert.deepEqual(m.panel.panels, [["K", "L"]]);
  });
});

describe("§32: the full example", () => {
  test("six items, four call items with each immediate parent, entered paths, idle park and the Basis arguments", () => {
    const p = conveneRun();
    const x = itemsOf(p);
    for (const k of Object.keys(ITEMS) as (keyof typeof ITEMS)[]) assert.deepEqual(sized(x[k]), ITEMS[k], k);
    const c = callsOf(EXAMPLE, CONVENE, sha(x.invocation));
    c.items.forEach((item, i) => assert.deepEqual(sized(item), [CALLS[i]![1], CALLS[i]![2]], `call ${i}`));
    // The diagnostic's root is the Replay's invocation.
    assert.equal(hex(rootBindingBytes(traceRoot(c.trace))), x.invocation);
    // The Basis carries root arguments 1–5; the invocation carries 0 too.
    const args = arrayItems(arrayItems(x.basis)[6]!).map((e) => arrayItems(e)[0]);
    assert.deepEqual(args, ["01", "02", "03", "04", "05"]);
    const invArgs = arrayItems(arrayItems(x.invocation)[5]!);
    // One pair per parameter in order, idle (J) first.
    assert.deepEqual([invArgs.length, invArgs[0]], [6, ar("07", bs(J))]);
    assert.ok(p.r.outcome.ok);
    assert.equal(runCall(p.r.outcome.run, 0, 1).executed, false);
    const calc = calculated(x.basis, graphFor(CONVENE));
    assert.equal(calculationInstruction(calc, 0, 1).executed, false);
  });
});

describe("§32: all 128 reports", () => {
  test("each run: every hop on execution and after transport, the model's items and positions, four calls, verified; eight concatenations", () => {
    const items = RUNS.map((r, i) => checkReport(r.a, r.edited, `${i}`));
    for (const k of Object.keys(CONCATENATIONS) as (keyof typeof CONCATENATIONS)[]) {
      const list = items.map((x) => x[k]);
      const [distinct, octets, digest] = CONCATENATIONS[k];
      assert.equal(new Set(list).size, distinct, k);
      assert.deepEqual(concatenation(list), [octets, digest], k);
    }
  });
});

describe("§32: the changes and levels", () => {
  test("flip, idle, z and the edit keep Answer and Candidates and change every call digest; their Basis and Replay digests; each verifies at its own inputs", () => {
    const x0 = itemsOf(conveneRun());
    const c0 = callsOf(EXAMPLE);
    const cases: [keyof typeof CHANGES, Args, string][] = [
      ["flip", { ...EXAMPLE, flip: true }, CONVENE], ["idle", { ...EXAMPLE, idle: "L" }, CONVENE], ["z", { ...EXAMPLE, z: "L" }, CONVENE],
      ["edit", EXAMPLE, EDITED],
    ];
    for (const [what, a, program] of cases) {
      const p = conveneRun({ args: a, program });
      const x = itemsOf(p);
      assert.deepEqual([x.answer, x.candidates], [x0.answer, x0.candidates], what);
      assert.deepEqual([sha(x.basis), sha(x.replay)], CHANGES[what], what);
      assert.notEqual(sha(x.invocation), sha(x0.invocation), what);
      const c = callsOf(a, program, sha(x.invocation));
      for (let i = 0; i < 4; i += 1) assert.notEqual(sha(c.items[i]!), sha(c0.items[i]!), `${what} call ${i}`);
      assert.equal(verifyConvene(claimOfItems(x), { args: a, program }).r.ok, true, what);
      assert.equal(verifyConvene(claimOfItems(x)).r.ok, false, `${what} under the original inputs`);
      // The model moves with the change: flipping swaps the trails, z changes both reserves.
      const m = conveneModel(a, { edited: program === EDITED });
      assert.ok(p.r.outcome.ok);
      assert.equal(positionsOf(runSide(p.r.outcome.run), program === EDITED ? EDIT_PLANS : PLANS, m, what, program === EDITED ? WRITTEN.edit : WRITTEN.original), m.positions);
    }
  });

  test("the edit keeps every argument value of all four calls and changes a's contributors, also at x = y where the two trails agree", () => {
    for (const [xv, yv] of [["K", "L"], ["K", "K"]] as [Nominee, Nominee][]) {
      const a: Args = { ...EXAMPLE, x: xv, y: yv };
      const r0 = callsOf(a).run;
      const r1 = callsOf(a, EDITED).run;
      for (const path of [[0], [0, 0], [2], [2, 0]]) {
        const parent = path.length === 1 ? 0 : runSide(r0).instance([path[0]!]);
        const k = path.at(-1)!;
        const v0 = runCall(r0, parent, k);
        const v1 = runCall(r1, parent, k);
        assert.ok(v0.executed && v1.executed);
        assert.deepEqual(v1.arguments.map(enc), v0.arguments.map(enc), `${xv}${yv} ${JSON.stringify(path)}`);
      }
      const team0 = runSide(r0).items(0, 0, 0)!;
      const team1 = runSide(r1).items(0, 0, 0)!;
      const teamB = runSide(r1).items(0, 2, 0)!;
      assert.equal(enc(team0.collection(0)!), enc(team1.collection(0)!));
      // The edited a links like b; written items now read y, x, y. Even at x = y the sites differ by span.
      assert.deepEqual(team1.elements(0), teamB.elements(0));
      if (xv !== yv) assert.notDeepEqual(team0.elements(0), team1.elements(0));
      else assert.deepEqual([team0.elements(0), team1.elements(0)], [[0, 0, 0], [0, 0, 0]]);
      if (xv === yv) {
        const trailA = runSide(r1).items(1, 0, 2)!;
        const trailB = runSide(r1).items(3, 0, 2)!;
        const reached = (t: typeof trailA) => [0, 1].find((i) => t.site(i).reached)!;
        assert.equal(enc(trailA.collection(reached(trailA))!), enc(trailB.collection(reached(trailB))!));
        assert.notEqual(trailA.site(reached(trailA)).path[0], trailB.site(reached(trailB)).path[0]);
      }
    }
  });

  const invocationAt = (invocation: string, level: Level) => {
    const it = arrayItems(invocation);
    assert.equal(it[8], tx("replay"));
    it[8] = tx(level);
    return ar(...it);
  };
  test("only the level changes: each level's invocation and Replay on the same Basis; each verifies at its own level and pin only", () => {
    const x = itemsOf(conveneRun());
    const claims = new Map<Level, ReturnType<typeof claimOf>>();
    for (const level of Object.keys(LEVELS) as Level[]) {
      const invocation = invocationAt(x.invocation, level);
      const ev = arrayItems(x.evaluation);
      ev[3] = bs(sha(invocation));
      const claim = claimOf(ar(...ev), x.basis, invocation);
      assert.deepEqual([invocation.length / 2, sha(claim.invocation), sha(claim.replay)], LEVELS[level], level);
      claims.set(level, claim);
    }
    for (const [level, claim] of claims) {
      for (const chosen of claims.keys()) assert.equal(verifyConvene(claim, { level: chosen }).r.ok, chosen === level, `${level} under ${chosen}`);
      assert.equal(verifyConvene(claim, { level, program: EDITED }).r.ok, false, `${level} under the edit's pin`);
    }
  });

  test("the actual Answer and Candidates runs give the model's bytes at every mask, nominee pair and flip of the original", () => {
    for (const r of RUNS.filter((x) => !x.edited)) {
      const m = conveneModel(r.a);
      for (const level of ["answer", "candidates"] as const) {
        const o = runCalls(selectionOf(CONVENE, [DESK, CARD]), argsOf(r.a), ["board"], ["eligible"], level, false, null, [], [], [], () => true);
        assert.ok(o.outcome.ok);
        assert.equal(hex(resultBytes(encodeObservation(o.outcome.observation))), level === "answer" ? m.answer : m.candidates, `${JSON.stringify(r.a)} ${level}`);
      }
    }
  });
});

describe("§32: the substituted Basis", () => {
  /** Both reserves on the run and on the calculation: links and argument values. */
  function reserves(run: ProgramRun, basis: string, program: string, deskBytes: string, onRun: string, onCalc: string, runElements: number[], calcElements: number[]) {
    const calc = calculated(basis, graphFor(program, deskBytes));
    const rs = runSide(run);
    const cs = calculationSide(calc);
    for (const k of [0, 2]) {
      const dr = rs.instance([k]);
      const dc = cs.instance([k]);
      const a = rs.items(dr, 0, 3)!;
      const b = cs.items(dc, 0, 3)!;
      assert.deepEqual([enc(a.collection(0)!), a.elements(0)], [onRun, runElements], `run reserve at ${k}`);
      assert.deepEqual([enc(b.collection(0)!), b.elements(0)], [onCalc, calcElements], `calculated reserve at ${k}`);
      assert.equal(enc(rs.call(dr, 0)!.arguments[3]!), onRun);
      assert.equal(enc(cs.call(dc, 0)!.arguments[3]!), onCalc);
      // The bound value read is the received Basis's z, not the run's.
      assert.equal(enc(cs.param(0, 5)!), enc(argsOf({ ...EXAMPLE, z: "L" })[5]![1]));
    }
  }
  test("z = L's Basis with the original evaluation: the published Replay; calculation gives {L} from items 0 and 1, the run {J}; verification fails", () => {
    const x0 = itemsOf(conveneRun());
    const xl = itemsOf(conveneRun({ args: { ...EXAMPLE, z: "L" } }));
    const claim = claimOf(x0.evaluation, xl.basis, x0.invocation);
    assert.deepEqual([claim.replay.length / 2, sha(claim.replay)], [98, SUBSTITUTED_REPLAY]);
    assert.equal(stage(xl.basis, graphFor(CONVENE)), "pass");
    const p = conveneRun();
    assert.ok(p.r.outcome.ok);
    reserves(p.r.outcome.run, xl.basis, CONVENE, DESK, keySetHex(["J"]), keySetHex(["L"]), [0, 0], [0, 0]);
    assert.equal(verifyConvene(claim).r.ok, false);
  });
  test("control: Set[z,x] in both reserves, both programs repinned; the run maps items to [0,1], calculation to [1,0]; verification fails", () => {
    const zx = desk({ reserve: keySet("z", "x") });
    const program = convene({ deskPin: sha(zx) });
    const run = (a: Args) => conveneRun({ args: a, program, desk: zx });
    const x0 = itemsOf(run(EXAMPLE));
    const xl = itemsOf(run({ ...EXAMPLE, z: "L" }));
    const claim = claimOf(x0.evaluation, xl.basis, x0.invocation);
    assert.equal(stage(xl.basis, graphFor(program, zx)), "pass");
    const p = run(EXAMPLE);
    assert.ok(p.r.outcome.ok);
    // J < K < L with x = K.
    reserves(p.r.outcome.run, xl.basis, program, zx, keySetHex(["J", "K"]), keySetHex(["K", "L"]), [0, 1], [1, 0]);
    assert.equal(verifyConvene(claim, { program, desk: zx }).r.ok, false);
    assert.equal(verifyConvene(claimOfItems(x0), { program, desk: zx }).r.ok, true);
  });
  test("three other Basis edits: the trail answer with eligible fails selection, omitting z or adding idle fails exact demand; each is a 4.11 negative and fails verification", () => {
    const x = itemsOf(conveneRun());
    const items = arrayItems(x.basis);
    const trail = itemsOf(conveneRun({ answers: ["trail"], candidates: [] }));
    const trailItems = arrayItems(trail.basis);
    const args = arrayItems(items[6]!);
    const zEntry = arrayItems(args[4]!);
    assert.deepEqual([zEntry[0], zEntry[1]], ["05", ar("07", bs(J))]);
    const edits: [string, string][] = [
      ["trail answer", ar(...items.slice(0, 10), trailItems[10]!, items[11]!)],
      ["omit z", ar(...items.slice(0, 6), ar(...args.slice(0, 4)), ...items.slice(7))],
      ["insert idle", ar(...items.slice(0, 6), ar(ar("00", ar("07", bs(J))), ...args), ...items.slice(7))],
    ];
    for (const [what, basis] of edits) {
      assert.notEqual(basis, x.basis, what);
      assert.equal(stage(basis, graphFor(CONVENE)), "inputs", what);
      const claim = claimOf(x.evaluation, basis, x.invocation);
      assert.equal(verifyConvene(claim).r.ok, false, what);
    }
  });
});
