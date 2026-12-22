// Slice 3.54 (docs/alg2/3-54-call-items.md): one walker of §32's call items over either path, a
// landed run or the calculation of its received Basis. Each expected link comes from the hand model
// of ./convene-fixture.ts. The walker asserts every hop from the board's domain key and from both
// trails back to the root, with the pinned expression spans telling copies apart, and only then
// reads the positions octets from the witness's links.

import assert from "node:assert/strict";
import { calculationArgument, calculationArgumentItems, calculationInputs, calculationInstruction, type BasisCalculation } from "../src/calculation.ts";
import { inputsChild, inputsInstance } from "../src/inputs.ts";
import {
  checkProgram, programInstruction, programOutput, runArgumentItems, runCall, runInstance, runInstanceAt, runInstanceInstruction, type ProgramPlan,
  type ProgramRun,
} from "../src/program.ts";
import {
  ExpressionWork, inspectValues, setElement, setSize, ValueWork, type ItemInspection, type OperationRun, type SummaryRun, type Value, type ValuesRun,
} from "../src/value.ts";
import { recordField } from "../src/internal/value/row-match.ts";
import { arrayItems } from "./retain-fixture.ts";
import { enc } from "./prefer-fixture.ts";
import { CARD, CONVENE, DESK, keyListHex, keySetHex, tx, ar, type ConveneModel, type DeskModel } from "./convene-fixture.ts";
import { unhex } from "./hand.ts";

/** One path: a landed run or a calculation, with instances numbered by that path. */
export interface Side {
  readonly name: "run" | "calculation";
  instance(path: readonly number[]): number;
  parent(x: number): { readonly parent: number | null; readonly call: number | null; readonly path: number[] };
  items(x: number, k: number, j: number, meter?: ExpressionWork): ItemInspection<"call"> | null;
  /** The bound arguments of an executed call, or null when it is skipped. */
  call(x: number, k: number): { readonly child: number; readonly arguments: Value[]; readonly ports: Value[] } | null;
  values(x: number, k: number): ValuesRun;
  operation(x: number, k: number): OperationRun;
  summary(x: number, k: number): SummaryRun;
  /** The value bound to parameter p of instance x, or null for a hole. */
  param(x: number, p: number): Value | null;
}

export function runSide(run: ProgramRun): Side {
  const ins = (x: number, k: number) => {
    const e = runInstanceInstruction(run, x, k);
    assert.ok(e.executed);
    return e;
  };
  return {
    name: "run",
    instance: (path) => runInstanceAt(run, path),
    parent: (x) => {
      const i = runInstance(run, x);
      return { parent: i.parent, call: i.call, path: i.path };
    },
    items: (x, k, j, meter) => runArgumentItems(run, x, k, j, meter),
    call: (x, k) => {
      const c = runCall(run, x, k);
      return c.executed ? { child: c.child, arguments: c.arguments, ports: c.ports.map((p) => p.value) } : null;
    },
    values: (x, k) => ins(x, k).values!,
    operation: (x, k) => ins(x, k).operation!,
    summary: (x, k) => ins(x, k).summary!,
    param: (x, p) => runInstance(run, x).arguments[p]!,
  };
}

export function calculationSide(calc: BasisCalculation): Side {
  const inputs = calculationInputs(calc);
  const ins = (x: number, k: number) => {
    const c = calculationInstruction(calc, x, k);
    assert.ok(c.executed);
    return c;
  };
  return {
    name: "calculation",
    instance: (path) => {
      let x = 0;
      for (const k of path) {
        x = inputsChild(inputs, x, k);
        assert.ok(x >= 0, `a demanded call at ${JSON.stringify(path)}`);
      }
      return x;
    },
    parent: (x) => {
      const i = inputsInstance(inputs, x);
      return { parent: i.parent < 0 ? null : i.parent, call: i.call < 0 ? null : i.call, path: i.path };
    },
    items: (x, k, j, meter) => calculationArgumentItems(calc, x, k, j, meter),
    call: (x, k) => {
      const c = calculationInstruction(calc, x, k);
      if (!c.executed) return null;
      assert.ok(c.operation === "call");
      return { child: c.child, arguments: c.arguments, ports: c.ports };
    },
    values: (x, k) => {
      const c = ins(x, k);
      assert.ok(c.operation === "values");
      return c.run;
    },
    operation: (x, k) => {
      const c = ins(x, k);
      assert.ok(c.operation === "join" || c.operation === "where" || c.operation === "project" || c.operation === "match" || c.operation === "expand");
      return c.run;
    },
    summary: (x, k) => {
      const c = ins(x, k);
      assert.ok(c.operation === "summarize");
      return c.run;
    },
    param: (x, p) => {
      const a = calculationArgument(calc, x, p);
      return a.present ? a.value : null;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Plans and spans

const planOf = (h: string): ProgramPlan => {
  const r = checkProgram(unhex(h));
  assert.ok(r.ok);
  return r.plan;
};
export interface Plans { readonly convene: ProgramPlan; readonly desk: ProgramPlan; readonly card: ProgramPlan; readonly files: { convene: string; desk: string } }
export const plansOf = (convene = CONVENE, desk = DESK, card = CARD): Plans =>
  ({ convene: planOf(convene), desk: planOf(desk), card: planOf(card), files: { convene, desk } });

/** The written hex of value argument j of call instruction k, by its pinned span, and its path. */
export function argumentSpan(plan: ProgramPlan, file: string, k: number, j: number): { path: number[]; hex: string } {
  const a = programInstruction(plan, k).call!.arguments[j]!;
  assert.ok(a.expression !== null);
  return { path: [...a.expression.path], hex: file.slice(2 * a.expression.start, 2 * a.expression.end) };
}
/** The written item hex at a site path within an expression's hex, by CBOR heads alone. */
export function itemAt(expression: string, path: readonly number[]): string {
  let h = expression;
  for (const i of path) h = arrayItems(h)[i]!;
  return h;
}
export const PARAM = (n: string) => ar(tx("param"), tx(n));

// ---------------------------------------------------------------------------------------------
// One constructor, both link directions

export function checkCallSite(
  ins: ItemInspection<"call">, i: number, path: number[], kind: "list" | "set", elementOf: readonly number[], collection: string, what: string,
): void {
  const elements = kind === "list" ? elementOf.length : new Set(elementOf).size;
  assert.deepEqual(ins.site(i), { path, kind, items: elementOf.length, reached: true, elements }, what);
  assert.equal(enc(ins.collection(i)!), collection, what);
  assert.deepEqual(ins.elements(i), elementOf, what);
  elementOf.forEach((e, j) => assert.equal(ins.element(i, j), e, `${what} item ${j}`));
  for (let e = 0; e < elements; e += 1) {
    assert.deepEqual(ins.items(i, e), elementOf.flatMap((x, j) => (x === e ? [j] : [])), `${what} element ${e}`);
  }
}
export function identity(ins: ItemInspection<"call">, x: number, k: number, j: number, name: string, what: string): void {
  assert.deepEqual([ins.operation, ins.root, ins.instance, ins.instruction, ins.position, ins.name, ins.reducer, ins.term],
    ["call", "argument", x, k, j, name, null, null], what);
}

// ---------------------------------------------------------------------------------------------
// §32's walk

/** Root call instruction of each desk. */
export const DESKS = { a: 0, park: 1, b: 2 } as const;

/** Start at the observed key. Use operand and parent links to identify the producer even
 * when a second port contains the very same panel. The signed root has a longer prefix. */
export function teamFromBoard(s: Side, p: Plans, boardAt: number, a: number, what: string): ItemInspection<"call"> {
  const board = s.summary(0, boardAt);
  assert.equal(board.domainSize, 1, what);
  const row = board.request(0);
  assert.equal(row, 0, what);
  const key = board.key(0);
  assert.equal(enc(recordField(board.domainRow(row), "key", new ValueWork())), enc(key), what);
  const domain = programInstruction(p.convene, boardAt).operands[0]!;
  assert.ok(domain.kind === "instruction");
  assert.deepEqual([domain.instruction, domain.label], [a, "panels"], what);
  const desk = s.call(0, domain.instruction)!;
  assert.equal(enc(board.domain), enc(desk.ports[0]!), what);
  const emit = programOutput(p.desk, 0).operand;
  assert.ok(emit.kind === "instruction");
  assert.deepEqual([emit.instruction, emit.label], [0, "panels"], what);
  const card = s.call(desk.child, emit.instruction)!;
  assert.equal(enc(desk.ports[0]!), enc(card.ports[0]!), what);
  const panel = programOutput(p.card, 0).operand;
  assert.ok(panel.kind === "instruction");
  assert.deepEqual([panel.instruction, panel.label], [0, "rows"], what);
  const values = s.values(card.child, panel.instruction);
  assert.equal(enc(values.result), enc(card.ports[0]!), what);
  assert.deepEqual(values.contributors(row), [0], what);
  assert.equal(inspectValues(values, 0).count, 0, what);
  const cardParams = programInstruction(p.card, panel.instruction).parameters;
  assert.deepEqual(cardParams, [0], what);
  const fromCard = s.parent(card.child);
  assert.deepEqual(fromCard, { parent: desk.child, call: 0, path: [a, 0] }, what);
  const copy = s.items(fromCard.parent!, fromCard.call!, cardParams[0]!)!;
  identity(copy, desk.child, 0, 0, "team", what);
  assert.equal(copy.count, 0, what);
  const formal = programInstruction(p.desk, fromCard.call!).call!.arguments[copy.position]!;
  assert.deepEqual(formal.parameters, [0], what);
  assert.equal(argumentSpan(p.desk, p.files.desk, fromCard.call!, copy.position).hex, PARAM("team"), what);
  const fromDesk = s.parent(desk.child);
  assert.deepEqual(fromDesk, { parent: 0, call: a, path: [a] }, what);
  const root = s.items(fromDesk.parent!, fromDesk.call!, formal.parameters[0]!)!;
  identity(root, 0, a, 0, "team", what);
  const team = root.collection(0)!;
  assert.equal(enc(team), enc(key), what);
  for (let e = 0; e < setSize(key); e++) {
    const items = root.items(0, e);
    assert.ok(items.length > 0, what);
    for (const j of items) assert.equal(enc(setElement(team, root.element(0, j))), enc(setElement(key, e)), what);
  }
  return root;
}

/**
 * Every hop of one Desk side (a or b) on one path, asserted against the model: the root team
 * constructor, the copy through Desk's argument 0 (zero sites), the trail's reached arm and each
 * item back to root parameter 3 or 4 by the pinned spans, the reserve; then its nine positions
 * octets read from the witness's links. For a, first the board domain's key back to the root
 * constructor through a.panels, emit.panels and Card's panel.rows.
 */
export function deskPositions(s: Side, p: Plans, m: ConveneModel, which: "a" | "b", what: string, written: { a: readonly string[]; b: readonly string[] } = { a: ["x", "y", "x"], b: ["y", "x", "y"] }): string {
  const d: DeskModel = m[which];
  const k = DESKS[which];
  const deskX = s.instance([k]);
  const cardX = s.instance([k, 0]);
  // Immediate parents.
  assert.deepEqual(s.parent(deskX), { parent: 0, call: k, path: [k] }, `${what} ${which} parent`);
  assert.deepEqual(s.parent(cardX), { parent: deskX, call: 0, path: [k, 0] }, `${what} ${which} card parent`);
  const deskCall = s.call(0, k)!;
  const cardCall = s.call(deskX, 0)!;
  assert.deepEqual([deskCall.child, cardCall.child], [deskX, cardX], what);
  // The root team constructor: argument 0 of the root's call k.
  const root = which === "a" ? teamFromBoard(s, p, 5, k, what) : s.items(0, k, 0)!;
  identity(root, 0, k, 0, "team", `${what} ${which} root team`);
  assert.equal(root.count, 1, what);
  checkCallSite(root, 0, [], "set", d.teamElements, keySetHex(d.teamSet), `${what} ${which} root team`);
  const teamSpan = argumentSpan(p.convene, p.files.convene, k, 0);
  assert.deepEqual(teamSpan.path, [2, 0, 2], what);
  written[which].forEach((n, j) => assert.equal(itemAt(teamSpan.hex, [2, j]), PARAM(n), `${what} ${which} team item ${j}`));
  assert.equal(enc(deskCall.arguments[0]!), keySetHex(d.teamSet), what);
  // Desk's argument 0 copies Desk parameter 0: zero sites.
  const copy = s.items(deskX, 0, 0)!;
  identity(copy, deskX, 0, 0, "team", what);
  assert.equal(copy.count, 0, `${what} ${which} Desk team is a copy`);
  assert.deepEqual(programInstruction(p.desk, 0).call!.arguments[0]!.parameters, [0], what);
  assert.equal(argumentSpan(p.desk, p.files.desk, 0, 0).hex, PARAM("team"), what);
  assert.equal(enc(s.param(deskX, 0)!), keySetHex(d.teamSet), what);
  assert.equal(enc(cardCall.arguments[0]!), keySetHex(d.teamSet), what);

  // The trail: the reached arm and each item back to root parameter 3 (x) or 4 (y).
  const trail = s.items(deskX, 0, 2)!;
  identity(trail, deskX, 0, 2, "trail", what);
  const trailSpan = argumentSpan(p.desk, p.files.desk, 0, 2);
  assert.deepEqual(trailSpan.path, [2, 2, 2], what);
  assert.equal(trail.count, 2, what);
  assert.deepEqual([trail.site(0).path, trail.site(1).path], [[2], [3]], what);
  const reached = [0, 1].filter((i) => trail.site(i).reached);
  assert.equal(reached.length, 1, what);
  const arm = trail.site(reached[0]!).path[0]!;
  assert.equal(arm, d.arm, `${what} ${which} arm`);
  checkCallSite(trail, reached[0]!, [arm], "list", [0, 1, 2], keyListHex(d.trail), `${what} ${which} trail`);
  assert.equal(trail.site(1 - reached[0]!).elements, null, what);
  assert.throws(() => trail.items(1 - reached[0]!, 0), RangeError, what);
  const deskArgs = programInstruction(p.convene, k).call!.arguments;
  const producers: number[] = [];
  for (let e = 0; e < 3; e += 1) {
    const [item] = trail.items(reached[0]!, e);
    producers.push(item!);
    const name = d.trailNames[item!]!;
    // The item copies Desk's parameter x (3) or y (4) ...
    assert.equal(itemAt(trailSpan.hex, [arm, 2, item!]), PARAM(name), `${what} ${which} trail item ${item}`);
    const deskParam = name === "x" ? 3 : 4;
    // ... which the root's call k received as argument 3 or 4, a copy of root parameter 3 or 4.
    const rootArg = s.items(0, k, deskParam)!;
    assert.equal(rootArg.count, 0, what);
    assert.equal(argumentSpan(p.convene, p.files.convene, k, deskParam).hex, PARAM(name), what);
    assert.deepEqual(deskArgs[deskParam]!.parameters, [d.trailRoot[item!]!], `${what} ${which} trail item ${item} to the root`);
    assert.equal(enc(s.param(0, d.trailRoot[item!]!)!), enc(s.param(deskX, deskParam)!), what);
  }
  // The reserve.
  const reserve = s.items(deskX, 0, 3)!;
  identity(reserve, deskX, 0, 3, "reserve", what);
  assert.equal(reserve.count, 1, what);
  checkCallSite(reserve, 0, [], "set", d.reserveElements, keySetHex(d.reserve), `${what} ${which} reserve`);
  assert.equal(enc(cardCall.arguments[3]!), keySetHex(d.reserve), what);
  const byte = (n: number) => n.toString(16).padStart(2, "0");
  return [...root.elements(0), arm, ...producers, ...reserve.elements(0)].map(byte).join("");
}

/** a then b. */
export const positionsOf = (s: Side, p: Plans, m: ConveneModel, what: string, written?: { a: readonly string[]; b: readonly string[] }) =>
  deskPositions(s, p, m, "a", what, written) + deskPositions(s, p, m, "b", what, written);
