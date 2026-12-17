// Shared helpers of the 3.43 tests (docs/alg2/3-43-restrictions.md): outcomes, sites, the run
// views and the exact decision lookups. The twenty decisions of program bytes §11 are written out
// by hand below; nothing here derives an expected value from the witness.

import assert from "node:assert/strict";
import { demandAt } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { sequenceEntry, sequenceStep, sequenceSteps } from "../src/sequence.ts";
import { strictMisses } from "../src/strict.ts";
import { decodeValue, encodeValue, setSize, type Value } from "../src/value.ts";
import {
  ProgramWork, resolveProgram, runInstance, runInstanceInstruction, runProgramContext, runResults, runSequence, runSlot, runStepInstance,
  runStepInstruction, runStepSlot,
  type Assignment, type ContextColumn, type Decision, type ProgramGraph, type ProgramRun, type Restriction, type RunProgramResult,
  type ResolveProgramResult,
} from "../src/program.ts";
import { table } from "./calls-fixture.ts";
import { hex, Q_BN, sha, unhex, type Call, type Store } from "./slots-fixture.ts";
import { A, COMPARE, D, declared, E, five, M, PARENT, R, tableOf, WINDOW, type Five, type Meta } from "./restrictions-fixture.ts";

export function lazyValue<T>(f: () => T): () => T {
  let v: T | undefined;
  return () => (v ??= f());
}

/** The question bytes of demand d of step t. */
export const askedAt = (run: ProgramRun, t: number, d: number) => hex(encodeRequest(demandAt(sequenceStep(runSequence(run), t).demands, d).request));

// ---------------------------------------------------------------------------------------------
// Helpers

export const value = (h: string): Value => {
  const d = decodeValue(unhex(h));
  assert.ok(d.ok, "a hand value decodes");
  return d.value;
};
export const enc = (v: Value) => hex(encodeValue(v).bytes);
export type Outcome = RunProgramResult | ResolveProgramResult | { ok: true } | { ok: false; reason: string; site?: unknown };
export const refusal = (r: Outcome) => (r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`);
export const path = (...steps: (readonly [string, number])[]) => JSON.stringify(steps);
export const ins = (...ks: number[]) => path(...ks.map((k) => ["instructions", k] as const));
export const slotAt = (calls: number[], j: number) => path(...calls.map((k) => ["instructions", k] as const), ["slots", j]);
export const ROOT = "[]";
export const graphOf = (root: string, items: readonly string[], meter = new ProgramWork()): ProgramGraph => {
  const r = resolveProgram(unhex(sha(root)), table([root, ...items]).lookup, meter);
  assert.ok(r.ok, `resolves: ${refusal(r)}`);
  return r.graph;
};
export const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
export const out = (r: RunProgramResult) => runResults(ran(r)).map((v) => [v.label, enc(v.value)]);
export const sitesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) =>
  [...runInstance(run, runStepInstance(run, t)).path, runStepInstruction(run, t)].join("/"));
export const entriesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) => {
  const step = sequenceStep(runSequence(run), t);
  return Array.from({ length: step.names.length * setSize(step.keys) }, (_, d) => sequenceEntry(runSequence(run), t, d));
});
export const missesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) => {
  const read = runInstanceInstruction(run, runStepInstance(run, t), runStepInstruction(run, t));
  assert.ok(read.executed);
  return strictMisses(read.read!);
});
export const slotsOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) =>
  runSlot(run, runStepInstance(run, t), runStepSlot(run, t)));
export const answered = (log: Call[]) => log.filter((c) => c.kind === "answer").map((c) => c.arg);
export const ARGS = (q = Q_BN): [string, Value][] => [["q", value(q)]];
export const BOTH = ["original", "limited"];

/** lab = R, engineering = E, catalog = (A,M). */
export const BIND: Assignment[] = [["lab", [R]], ["engineering", [E]], ["catalog", [A, M]]];
/** §11's three restrictions in 13 §2 order. */
export const RESTRICT: Restriction[] = [[[2], 2, [[1]]], [[2], 3, [[1, D]]], [[2, 1], 1, [[0, D]]]];
export const WINDOW_GRAPH = lazyValue(() => graphOf(WINDOW, [PARENT, COMPARE]));
export const PIN_WINDOW = sha(WINDOW);

// The twenty decisions, by hand, in order. Declared instances: root, Parent at [2], Compare at
// [2,0] (out) and at [2,1] (back). Table R0 E1 A2 M3 D4.
export const exec = (selection: readonly string[]): Decision => ({ kind: "execution", path: [], pin: PIN_WINDOW, selection: [...selection] });
export const slotD = (p: number[], ordinal: number, columns: number[], parents: number[] | null = null): Decision =>
  ({ kind: "slot", path: p, ordinal, columns, parents });
export const argD = (p: number[], ordinal: number): Decision => ({ kind: "argument", path: p, ordinal });
export const keyD = (p: number[], ordinal: number, slot: number, columns: number[]): Decision => ({ kind: "key", path: p, ordinal, slot, columns });
export const ORACLE = (selection: readonly string[] = BOTH): Decision[] => [
  exec(selection),
  slotD([], 0, [R]), slotD([], 1, [E]), slotD([], 2, [A, M]),
  keyD([], 0, 2, [A, M]),
  argD([], 2),
  // Parent: lab and engineering unchanged; maps keeps catalog's 1 (M); changes narrows catalog's 1 to D.
  slotD([2], 0, [R]), slotD([2], 1, [E]), slotD([2], 2, [M], [1]), slotD([2], 3, [D], [1]),
  argD([2], 0),
  // out: look ← maps (M), check ← changes (D), both unchanged.
  slotD([2, 0], 0, [M]), slotD([2, 0], 1, [D]),
  keyD([2, 0], 0, 0, [M]), keyD([2, 0], 2, 1, [D]),
  argD([2], 1),
  // back: look ← changes (D) unchanged; check ← maps narrows its 0 (M) to D.
  slotD([2, 1], 0, [D]), slotD([2, 1], 1, [D], [0]),
  keyD([2, 1], 0, 0, [D]), keyD([2, 1], 2, 1, [D]),
];
/** The site each decision belongs to, in the same order. */
export const SITES = [
  ROOT, slotAt([], 0), slotAt([], 1), slotAt([], 2), ins(0), ins(2),
  slotAt([2], 0), slotAt([2], 1), slotAt([2], 2), slotAt([2], 3), ins(2, 0),
  slotAt([2, 0], 0), slotAt([2, 0], 1), ins(2, 0, 0), ins(2, 0, 2), ins(2, 1),
  slotAt([2, 1], 0), slotAt([2, 1], 1), ins(2, 1, 0), ins(2, 1, 2),
];

/**
 * A lookup that permits only the exact inputs listed, in order. Position `deny` gets false.
 * Every input is recorded; any input other than the next listed one fails the test.
 */
export function oracle(expected: readonly Decision[], deny: ReadonlySet<number> = new Set()) {
  const seen: unknown[] = [];
  const decide = function (this: unknown, ...args: unknown[]): boolean {
    assert.equal(this, undefined, "a decision is a plain call");
    assert.equal(args.length, 1, "a decision takes one input");
    const input = args[0];
    const i = seen.length;
    seen.push(input);
    assert.ok(i < expected.length, `an unlisted decision ${JSON.stringify(input)}`);
    assert.deepEqual(input, expected[i], `decision ${i}`);
    return !deny.has(i);
  };
  return { decide, seen };
}
/** A lookup that permits everything and records each input. */
export function permitAll() {
  const seen: Decision[] = [];
  return { decide: (d: Decision) => { seen.push(d); return true; }, seen };
}

export const go = (o: {
  labels?: readonly string[]; f?: Five; log?: Call[]; restrictions?: Restriction[]; bind?: Assignment[]; decide?: (d: Decision) => boolean | undefined;
  cols?: ContextColumn[]; meter?: ProgramWork; graph?: ProgramGraph; args?: [string, Value][]; clock?: bigint | null | "missing";
} = {}) => runProgramContext(o.graph ?? WINDOW_GRAPH(), o.args ?? ARGS(), o.labels ?? BOTH, o.clock === undefined ? null : o.clock,
  o.cols ?? tableOf(o.f ?? five(), o.log ?? []), o.bind ?? BIND, o.restrictions ?? RESTRICT, o.decide ?? permitAll().decide, o.meter);


/** Coordinates with an optional cutoff list, all hex but the cutoffs. */
export interface Scope {
  readonly source: string;
  readonly revision: string;
  readonly boundary: string;
  readonly cutoffs?: readonly (readonly [number, bigint, boolean])[];
}

/**
 * A context column over a keyed store, as in ./policy-fixture.ts: each route logs [route, kind,
 * argument] and answers only what the store lists. `guard` runs first in every route, so a test
 * can arm the routes after a run.
 */
export function routeColumn(name: string, c: Scope, s: Store, log: Call[], guard: () => void = () => {}, meta: Meta = {}): ContextColumn {
  return declared({
    name,
    source: unhex(c.source),
    revision: unhex(c.revision),
    boundary: unhex(c.boundary),
    cutoffs: (c.cutoffs ?? []).map((x) => [...x] as const),
    pins: (q) => {
      guard();
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "pins", arg: k });
      const f = s.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return f() as never;
    },
    lookup: ((ref: Uint8Array) => {
      guard();
      const k = hex(ref);
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    }) as never,
    answer: (q) => {
      guard();
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "answer", arg: k });
      const f = s.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return f() as never;
    },
  }, meta);
}
