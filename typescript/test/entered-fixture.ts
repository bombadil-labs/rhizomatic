// Hand fixtures for slice 4.8 (docs/alg2/4-8-calls.md): Echo, Scan, Inspect, Queue and Pair of
// invocation cases §§16–18, assembled by the hand encoder of ./hand.ts and ./policy-fixture.ts and
// checked against the published lengths and pins; catalog columns C and D in the three delivery
// states with signed coverage; columns and decisions that can be armed after a run; and a hand
// model of entry under 09 §§4–5 and 13 §3 that derives, from the cases alone, every decision,
// request, entry, item and outcome the tests then require of the witness. Expected bytes come from
// the independent encoders of ./invocation-fixture.ts and ./result-fixture.ts, never the witness.

import assert from "node:assert/strict";
import { encodeRequest, isRequest } from "../src/request.ts";
import { selectPublications, type Selection } from "../src/publication.ts";
import { runCallsFor, CALL_LIMITS, CallWork, type CallLimits, type RunCallsResult } from "../src/internal/calls.ts";
import { ROOT_LIMITS, type RootLimits } from "../src/internal/root.ts";
import { PROGRAM_LIMITS, type ProgramLimits } from "../src/internal/program.ts";
import type { Decision, Restriction, Assignment } from "../src/program.ts";
import type { Value } from "../src/value.ts";
import { listed } from "./computed-fixture.ts";
import { ar, bs, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, I_T, opd, program, qValue, store, X, type Store } from "./policy-fixture.ts";
import { arg, call, catQ, EMPTY_H, iface, imp, port, src, X_HEADERS, X_POINTERS, XB, x, ECHO, INSPECT, MARKER } from "./calls-fixture.ts";
import { callHex, pair, rootHex, type Component, type Level, type RootSpec } from "./invocation-fixture.ts";
import type { Inputs } from "./produce-fixture.ts";
import { lookupOf } from "./root-fixture.ts";
import { plain } from "./helpers/columns.ts";
import { value } from "./helpers/values.ts";
export { value } from "./helpers/values.ts";

export { ar, bs, clean, hex, sha, tx, unhex, x, XB };

// ---------------------------------------------------------------------------------------------
// The five programs of §§16–17, from their diagrams

export const T = I_T;
const KP = decl.param("keys", "relation", T);
const A_ARGS = [arg("keys", "relation", opd("keys"))];
const V = X.field(X.row, "value");
const projectRef = (n: string) => I_.project(opd(n, "rows"), X.record(["ref", X.field(V, "ref")]));

/** Echo: first and second, no slot, no import, no instruction, kept = first. */
export const ECHO16 = clean(program({
  params: [decl.param("first", "relation", T), decl.param("second", "relation", T)],
  outputs: [decl.out("kept", T, opd("first"))],
}));
export const ECHO_IFACE16 = iface([decl.param("first", "relation", T), decl.param("second", "relation", T)], [], [port("kept", T)]);
export const SCAN = clean(program({
  params: [KP], slots: [decl.slot("catalog")],
  imports: [imp("echo", sha(ECHO16), ECHO_IFACE16)],
  instructions: [
    decl.ins("body", I_.read("catalog", "body", opd("keys"))),
    decl.ins("seen", projectRef("body")),
    decl.ins("c", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("seen", "rows"))], [], ["kept"])),
  ],
  outputs: [decl.out("original", T, opd("keys")), decl.out("repeated", T, opd("c", "kept"))],
}));
export const SCAN_IFACE = iface([KP], [decl.slot("catalog")], [port("original", T), port("repeated", T)]);
export const INSPECT16 = clean(program({
  params: [KP], slots: [decl.slot("catalog")],
  instructions: [
    decl.ins("body", I_.read("catalog", "body", opd("keys"))),
    decl.ins("seen", projectRef("body")),
    decl.ins("pointers", I_.read("catalog", "pointers", opd("seen", "rows"))),
    decl.ins("kept", I_.where(opd("pointers", "rows"), MARKER)),
    decl.ins("marks", projectRef("kept")),
  ],
  outputs: [decl.out("present", T, opd("seen", "rows")), decl.out("marked", T, opd("marks", "rows"))],
}));
export const INSPECT_IFACE16 = iface([KP], [decl.slot("catalog")], [port("present", T), port("marked", T)]);
export const QUEUE = clean(program({
  params: [KP], slots: [decl.slot("evidence")],
  imports: [imp("inspect", sha(INSPECT16), INSPECT_IFACE16)],
  instructions: [decl.ins("c", call("inspect", A_ARGS, [src("catalog", "evidence")], ["present", "marked"]))],
  outputs: [decl.out("queue", T, opd("c", "present"))],
}));
export const PAIR = clean(program({
  params: [KP], slots: [decl.slot("a"), decl.slot("b")],
  imports: [imp("scan", sha(SCAN), SCAN_IFACE)],
  instructions: [
    decl.ins("l", call("scan", A_ARGS, [src("catalog", "a")], ["repeated"])),
    decl.ins("r", call("scan", A_ARGS, [src("catalog", "b")], ["repeated"])),
  ],
  outputs: [decl.out("left", T, opd("l", "repeated")), decl.out("right", T, opd("r", "repeated"))],
}));
/** The landed 3.41 fixtures agree with these diagrams. */
export const SAME_AS_LANDED = () => {
  assert.equal(ECHO16, clean(ECHO));
  assert.equal(INSPECT16, clean(INSPECT));
};

// ---------------------------------------------------------------------------------------------
// Arguments and their pairs

/** keys = {(x)} as a checked Value, freshly decoded each time. */
export const KEYS = () => value(qValue([x]));
/** Embedded pairs of 13 §1: [T, {(x)}] and [T, ∅]. */
export const PAIR_X = pair(T, ar(ar(bs(x))));
export const PAIR_EMPTY = pair(T, ar());

// ---------------------------------------------------------------------------------------------
// Columns C and D, the three delivery states, and arming

export type State = 0 | 1 | 2;
/** The revision of each state: 0 → 02, 1 → 01, 2 → 02. */
export const REVISION: Record<State, string> = { 0: "02", 1: "01", 2: "02" };
export const SOURCE = { C: "43", D: "44" } as const;
export type Name = keyof typeof SOURCE;
/** The component of a root slot for a column: [name, source, boundary 01, no cutoffs, trust (54,01)]. */
export const component = (n: Name): Component => [n, SOURCE[n], "01", [], ["54", "01"]];
/** The q of body(x) or pointers(x) at a column in a state. */
export const bodyAt = (n: Name, s: State) => catQ({ source: SOURCE[n], revision: REVISION[s] }, "body", x);
export const pointersAt = (n: Name, s: State) => catQ({ source: SOURCE[n], revision: REVISION[s] }, "pointers", x);

export interface Logged { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }
export interface Arm { on: boolean; readonly reads: string[] }
export const arm = (): Arm => ({ on: false, reads: [] });

/** A store for one column in one state, body(x) per the state and optionally pointers(x). */
export function catalogStore(n: Name, s: State, o: { pointers?: "supply" | "withhold" } = {}): Store {
  const st = store();
  const bq = bodyAt(n, s);
  if (s === 0) listed(st, bq, X_HEADERS, null, []);
  else if (s === 1) listed(st, bq, EMPTY_H, EMPTY_H, []);
  else listed(st, bq, X_HEADERS, X_HEADERS, [XB]);
  if (o.pointers !== undefined) listed(st, pointersAt(n, s), X_POINTERS, o.pointers === "withhold" ? null : X_POINTERS, o.pointers === "withhold" ? [] : [XB]);
  return st;
}

/**
 * A context column whose routes accept only what its store lists. Every property is a getter: once
 * armed, reading any of them is logged and throws, so an inspection after the run that read a
 * route or coordinate would fail the test.
 */
export function ctxColumn(n: Name, s: State, st: Store, log: Logged[], a: Arm, over: { trustChoice?: string } = {}) {
  const fields: Record<string, unknown> = {
    name: n, source: unhex(SOURCE[n]), revision: unhex(REVISION[s]), boundary: unhex("01"), cutoffs: [], generation: 2, profile: "preview.1",
    trust: { authority: unhex("54"), choice: unhex(over.trustChoice ?? "01") },
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      assert.ok(isRequest(args[0]));
      const k = hex(encodeRequest(args[0]));
      log.push({ route: n, kind: "pins", arg: k });
      const f = st.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${n}'s pins`);
      return f();
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const k = hex(args[0] as Uint8Array);
      log.push({ route: n, kind: "lookup", arg: k });
      const f = st.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${n}'s lookup`);
      return f();
    },
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      assert.ok(isRequest(args[0]));
      const k = hex(encodeRequest(args[0]));
      log.push({ route: n, kind: "answer", arg: k });
      const f = st.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${n}'s answers`);
      return f();
    },
  };
  const c: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    Object.defineProperty(c, k, {
      enumerable: true,
      get() {
        if (a.on) {
          a.reads.push(`${n}.${k}`);
          throw new Error(`armed: ${n}.${k} was read after the run`);
        }
        return v;
      },
    });
  }
  return c as never;
}

/** A recording decision function that permits unless `deny` says so, and throws once armed. */
export function decider(a: Arm, deny: (d: Decision) => boolean = () => false) {
  const seen: Decision[] = [];
  const decide = (d: Decision) => {
    if (a.on) {
      a.reads.push(`decide ${d.kind}`);
      throw new Error("armed: a decision after the run");
    }
    seen.push(d);
    return !deny(d);
  };
  return { decide, seen };
}

/** The caller's own selection for direct supply; program lookups end with selection. */
export function directSelection(root: string, items: readonly string[]): Selection {
  const armed = { throws: false };
  const r = selectPublications(unhex(sha(root)), lookupOf([root, ...items], [], armed), []);
  assert.ok(r.ok, "the selection checks");
  armed.throws = true;
  return r.selection;
}

export interface Exec {
  readonly selection: Selection;
  readonly args?: readonly (readonly [string, Value])[];
  readonly answers: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: Level;
  readonly batch?: boolean;
  readonly clock?: bigint | null | "missing";
  readonly table?: readonly unknown[];
  readonly assignments?: readonly Assignment[];
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean | undefined;
  readonly meter?: CallWork;
  readonly limits?: CallLimits;
  readonly rootLimits?: RootLimits;
  readonly programLimits?: ProgramLimits;
}
/** One authorized execution with defaults: keys = {(x)}, no candidates, Answer, batch false, history, everything permitted. */
export function exec(o: Exec): RunCallsResult {
  return runCallsFor(o.selection, o.args ?? [["keys", KEYS()]], o.answers, o.candidates ?? [], o.level ?? "answer", o.batch ?? false,
    o.clock ?? null, o.table ?? [], o.assignments ?? [], o.restrictions ?? [], o.decide ?? (() => true), o.meter ?? new CallWork(),
    o.limits ?? CALL_LIMITS, o.rootLimits ?? ROOT_LIMITS, o.programLimits ?? PROGRAM_LIMITS);
}

// ---------------------------------------------------------------------------------------------
// The hand model of one Pair execution (§§17–18), derived from 09 §§4–5 and 13 §§1–3 alone

export type Bind = "CD" | "CC";
export interface PairCase { readonly level: Level; readonly bind: Bind; readonly sel: readonly (0 | 1)[]; readonly c: State; readonly d: State }
export const LEVELS: readonly Level[] = ["answer", "candidates", "basis", "replay"];
export const SELECTIONS: readonly (readonly (0 | 1)[])[] = [[0], [1], [0, 1]];
/** The 216 cases of §18 in its order, the last choice varying fastest. */
export function cases(): PairCase[] {
  const out: PairCase[] = [];
  for (const level of LEVELS) for (const bind of ["CD", "CC"] as const) for (const sel of SELECTIONS) {
    for (const c of [0, 1, 2] as const) for (const d of [0, 1, 2] as const) out.push({ level, bind, sel, c, d });
  }
  return out;
}
export const LABELS = ["left", "right"] as const;

export interface Expected {
  /** The 11 decisions in order, as [kind, path, ordinal or null]. */
  readonly decisions: readonly (readonly [string, readonly number[], number | null])[];
  readonly root: string;
  /** Entered calls in order: path and complete item hex. */
  readonly entries: readonly { readonly path: readonly number[]; readonly parent: number | null; readonly instruction: number; readonly item: string }[];
  /** Physical answer requests in order: [column, q hex]. */
  readonly requests: readonly (readonly [Name, string])[];
  /** Logical body reads, a reuse included. */
  readonly reads: number;
  readonly outcome: { readonly ok: true; readonly left?: "x"; readonly right?: "x" } | { readonly ok: false; readonly site: string };
}

/**
 * Derive one case by hand. Binding asks execution, slots a and b, then at each site in declaration
 * order the argument flow to Scan, Scan's slot, its body key flow and its argument flow to Echo
 * (09 §4, every declared site even when unused). Execution runs demanded sites in declaration
 * order; each Scan reads body(x) at its column, refusing incomplete at i/0 when the response is
 * withheld; otherwise it enters Echo with keys and the projected rows. A repeated q reuses the
 * first answer (3.25), so only its first use is a physical request.
 */
export function derive(k: PairCase): Expected {
  const cols: [Name, Name] = ["C", k.bind === "CD" ? "D" : "C"];
  const stateOf = (n: Name): State => (n === "C" ? k.c : k.d);
  const decisions: (readonly [string, readonly number[], number | null])[] = [["execution", [], null], ["slot", [], 0], ["slot", [], 1]];
  for (const i of [0, 1]) decisions.push(["argument", [], i], ["slot", [i], 0], ["key", [i], 0], ["argument", [i], 2]);
  const slots = [[component(cols[0])], [component(cols[1])]];
  const spec: RootSpec = { pin: sha(PAIR), publications: [], args: [PAIR_X], outputs: k.sel, candidates: [], level: k.level, at: null, batch: false, slots, restrictions: [] };
  const root = clean(rootHex(spec));
  const entries: { path: number[]; parent: number | null; instruction: number; item: string }[] = [];
  const requests: [Name, string][] = [];
  const asked = new Set<string>();
  let reads = 0;
  for (const i of k.sel) {
    const scan = clean(callHex(sha(root), i, [PAIR_X]));
    entries.push({ path: [i], parent: null, instruction: i, item: scan });
    const scanAt = entries.length - 1;
    const n = cols[i]!;
    const q = clean(bodyAt(n, stateOf(n)));
    reads += 1;
    if (!asked.has(q)) {
      asked.add(q);
      requests.push([n, q]);
    }
    if (stateOf(n) === 0) return { decisions, root, entries, requests, reads, outcome: { ok: false, site: JSON.stringify([["instructions", i], ["instructions", 0]]) } };
    const second = stateOf(n) === 2 ? PAIR_X : PAIR_EMPTY;
    entries.push({ path: [i, 2], parent: scanAt, instruction: 2, item: clean(callHex(sha(scan), 2, [PAIR_X, second])) });
  }
  const outcome: { ok: true; left?: "x"; right?: "x" } = { ok: true };
  if (k.sel.includes(0)) outcome.left = "x";
  if (k.sel.includes(1)) outcome.right = "x";
  return { decisions, root, entries, requests, reads, outcome };
}

/** One Pair execution of a case, with fresh stores and arming. */
export function runPairCase(k: PairCase, o: { reverse?: boolean; deny?: (d: Decision) => boolean; meter?: CallWork } = {}) {
  const log: Logged[] = [];
  const a = arm();
  const { decide, seen } = decider(a, o.deny);
  const table = [ctxColumn("C", k.c, catalogStore("C", k.c), log, a), ctxColumn("D", k.d, catalogStore("D", k.d), log, a)];
  const answers = k.sel.map((i) => LABELS[i]!);
  const r = exec({
    selection: directSelection(PAIR, [SCAN, ECHO16]), answers: o.reverse === true ? answers.slice().reverse() : answers, level: k.level,
    table, assignments: [["a", [0]], ["b", [k.bind === "CD" ? 1 : 0]]], decide, ...(o.meter === undefined ? {} : { meter: o.meter }),
  });
  a.on = true;
  return { r, log, seen, arm: a };
}
export const pairInputs = (k: PairCase): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: k.sel.map((i) => LABELS[i]!),
    level: k.level as "basis" | "replay",
    table: (log) => [ctxColumn("C", k.c, catalogStore("C", k.c), log as never, a), ctxColumn("D", k.d, catalogStore("D", k.d), log as never, a)],
    assignments: [["a", [0]], ["b", [k.bind === "CD" ? 1 : 0]]],
  };
};
