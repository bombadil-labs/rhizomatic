// Slice 4.8 (docs/alg2/4-8-calls.md), evidence 2 and 3: D and E's child of invocation cases §§1–2,
// One and Two of §6 at Start, Withdraw and Restore, Window of §8 with its restrictions in both
// orders under both selections (and the older 4.7 entry), and the controls of §§4, 7 and 14 against
// the existing runner. Every expected item is the hand encoder's (./invocation-fixture.ts) from the
// fields the cases state, checked against the published digests first; the existing runner is the
// reference only for outputs, local links, earlier work and request order, as the brief allows.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { compareObservations, observationForm } from "../src/observation.ts";
import { decodeInvocation, identityArgument, identityArguments } from "../src/invocation.ts";
import { selectionGraph } from "../src/publication.ts";
import {
  ProgramWork, runCall, runDecision, runDecisions, runInstance, runInstances, runProgramObserved, runResults,
  type ContextColumn, type Decision, type ObservedResult, type Restriction, type Assignment,
} from "../src/program.ts";
import { bindRoot, rootBindingBytes, RootWork, type RootColumn } from "../src/root.ts";
import {
  CallWork, compareCall, instanceEntry, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceRoot, type RunCallsResult,
} from "../src/calls.ts";
import { runCallsFor } from "../src/internal/calls.ts";
import { encodeValue, type Value } from "../src/value.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  C_DIGEST, C_SPEC, D_DIGEST, D_PUBLISHED, E_CHILD_DIGEST, E_DIGEST, E_SPEC, EIGHT, EIGHT_SPECS, callHex, oneChild, qBN, R_ARG, rootHex,
  SIX, SIX_SPECS, gArg, ROSTER_2, type RootSpec,
} from "./invocation-fixture.ts";
import { BODY, H, JONE, P, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { choiceOf, col, E_PARENT, FILTER, pairValue, RELAY, selectionOf, K_FILTER, K_FILTER_REF, FILTER_PIN, type Armed } from "./root-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT, V12 } from "./threshold-fixture.ts";
import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS, BIND as WINDOW_BIND, RESTRICT, value } from "./restrictions-helpers.ts";
import { ar, bs, clean, hex, ma, mb, sha, tx, unhex } from "./hand.ts";
import { decl, I_, I_T, opd, program, qValue, X, type Call } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src, BODY_PROGRAM, BODY_IFACE, EMPTY_H, PROOF_PROGRAM, PROOF_IFACE, PROOF_SET_T, P_O1, R_COORDS, Q0, Q1 } from "./calls-fixture.ts";
import { offer, H_T, store } from "./policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, ruleOf, RX, TEST0, TEST1 } from "./handoff-fixture.ts";
import { O1, o1 } from "./hand.ts";
import { CASE, CONNECT, bindOf as connectBind, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import { SEVEN_SPECS } from "./invocation-fixture.ts";
import { pair } from "./invocation-fixture.ts";
import { ECHO16, SCAN, PAIR, catalogStore, ctxColumn, arm, decider, KEYS, PAIR_X, PAIR_EMPTY, component, type Logged } from "./entered-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { column } from "./policy-fixture.ts";

const enc = (v: Value) => hex(encodeValue(v).bytes);
const items = (r: RunCallsResult) => Array.from({ length: traceEntries(r.diagnostic!) }, (_, i) => hex(traceBytes(r.diagnostic!, i)));
const paths = (r: RunCallsResult) => Array.from({ length: traceEntries(r.diagnostic!) }, (_, i) => traceEntry(r.diagnostic!, i).path);
const rootOf = (r: RunCallsResult) => hex(rootBindingBytes(traceRoot(r.diagnostic!)));
const siteOf = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);
const okRun = (r: RunCallsResult) => {
  assert.ok(r.outcome.ok, `succeeds: ${siteOf(r.outcome as never)}`);
  return r.outcome.run;
};
/** Read each entry back and require its actual arguments to equal the run's record of the call, pair by pair. */
function argumentsMatchRun(r: RunCallsResult) {
  const t = r.diagnostic!;
  const run = okRun(r);
  for (let i = 0; i < traceEntries(t); i += 1) {
    const inst = traceInstance(t, i);
    const parentInst = runInstance(run, inst).parent;
    assert.ok(parentInst !== null);
    const c = runCall(run, parentInst, traceEntry(t, i).instruction);
    assert.ok(c.executed && c.child === inst);
    const d = decodeInvocation("call", traceBytes(t, i), traceDigest(t, i));
    assert.ok(d.ok);
    assert.equal(identityArguments(d.identity), c.arguments.length);
    c.arguments.forEach((v, j) => assert.equal(enc(identityArgument(d.identity, j)), enc(v)));
    assert.deepEqual(runInstance(run, inst).arguments.map(enc), c.arguments.map(enc));
    assert.equal(instanceEntry(t, inst), i);
  }
}

// ---------------------------------------------------------------------------------------------
// A comparison with the existing runner

interface Both {
  readonly selection: () => ReturnType<typeof selectionOf>;
  readonly args: () => [string, Value][];
  readonly answers: readonly string[];
  readonly candidates?: readonly string[];
  readonly level: "answer" | "candidates" | "basis" | "replay";
  readonly batch?: boolean;
  readonly clock?: bigint | null;
  readonly table: (log: Call[] | Logged[]) => readonly (ContextColumn | RootColumn)[];
  readonly assignments?: readonly Assignment[];
  readonly restrictions?: readonly Restriction[];
}
/**
 * Run the existing observed runner (Candidates for Basis and Replay) and the new entry on fresh
 * tables. Require the same outcome, observation, results, request order and program work, and the
 * same decisions apart from the new entry's execution decision fields.
 */
function againstRunner(o: Both): { r: RunCallsResult; old: ObservedResult } {
  const lowLevel = o.level === "answer" ? "answer" : "candidates";
  const oldLog: Call[] = [];
  const newLog: Call[] = [];
  const oldSeen: Decision[] = [];
  const newSeen: Decision[] = [];
  const pm = new ProgramWork();
  const sel = o.selection();
  const old = runProgramObserved(selectionGraph(sel), o.args(), o.answers, lowLevel, o.clock ?? null, o.table(oldLog) as ContextColumn[], (o.assignments ?? []) as Assignment[],
    (o.restrictions ?? []) as Restriction[], (d) => (oldSeen.push(d), true), o.candidates ?? [], pm);
  const meter = new CallWork();
  const r = runCallsFor(o.selection(), o.args(), o.answers, o.candidates ?? [], o.level, o.batch ?? false, o.clock ?? null, o.table(newLog),
    o.assignments ?? [], o.restrictions ?? [], (d: Decision) => (newSeen.push(d), true), meter);
  assert.equal(siteOf(r.outcome as never), siteOf(old as never));
  assert.deepEqual(newLog, oldLog, "request order");
  assert.equal(newSeen.length, oldSeen.length);
  assert.deepEqual(newSeen.slice(1), oldSeen.slice(1));
  const e0 = newSeen[0]!;
  assert.ok(e0.kind === "execution" && e0.recordCalls === true && e0.batch === (o.batch ?? false));
  const { recordCalls: _r, batch: _b, publications: _p, level: newLevel, ...rest } = e0 as Decision & { kind: "execution" };
  const { level: oldLevel, ...oldRest } = oldSeen[0] as Decision & { kind: "execution" };
  assert.deepEqual([rest, newLevel, oldLevel], [oldRest, o.level, lowLevel]);
  assert.deepEqual(JSON.stringify(meter.root.program), JSON.stringify(pm), "the same program work");
  assert.equal(compareObservations(r.outcome.observation, old.observation, lowLevel), "equal");
  assert.equal(observationForm(r.outcome.observation), observationForm(old.observation));
  if (r.outcome.ok && old.ok) {
    assert.deepEqual(runResults(r.outcome.run).map((x) => [x.label, enc(x.value)]), runResults(old.run).map((x) => [x.label, enc(x.value)]));
    assert.equal(runInstances(r.outcome.run), runInstances(old.run));
    assert.equal(runDecisions(r.outcome.run), runDecisions(old.run));
    argumentsMatchRun(r);
  }
  return { r, old };
}

// ---------------------------------------------------------------------------------------------
// §1 D and §2 E's child

describe("invocations §§1–2: D and E's child", () => {
  const R = () => pairValue(R_ARG);
  test("C enters P at 0: D, 80 octets, with the parent digest binding the publication; the same answer as the runner", () => {
    assert.equal(clean(callHex(C_DIGEST, 0, [R_ARG])), clean(D_PUBLISHED));
    assert.equal(sha(D_PUBLISHED), D_DIGEST);
    const { r } = againstRunner({
      selection: () => selectionOf(hex(H), [hex(P)], [choiceOf([0n], BODY.KP, PIN.P)]), args: () => [["r", R()]], answers: ["keep"], level: "answer",
      table: () => [],
    });
    assert.equal(rootOf(r), clean(rootHex(C_SPEC)));
    assert.deepEqual(items(r), [clean(D_PUBLISHED)]);
    assert.deepEqual(traceEntry(r.diagnostic!, 0), { parent: null, instruction: 0, path: [0], length: 80 });
  });
  test("E's child: 80 octets under E's digest; the program issues zero requests and the child still receives the binding", () => {
    const want = clean(callHex(E_DIGEST, 0, [R_ARG]));
    assert.equal(sha(want), E_CHILD_DIGEST);
    const A = { name: "A", source: "53", revision: "11", boundary: "01", choice: "07" };
    const B = { name: "B", source: "52", revision: "12", boundary: "02", choice: "08" };
    const C = { name: "C", source: "52", revision: "12", boundary: "03", cutoffs: [[1, -1n, false]] as const, choice: "08" };
    const armed: Armed = { log: [] };
    const { r } = againstRunner({
      selection: () => selectionOf(E_PARENT, [FILTER]), args: () => [["r", R()]], answers: ["keep"], level: "replay", clock: 0n,
      table: () => [quiet(A, armed), quiet(B, armed), quiet(C, armed)], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]],
    });
    assert.deepEqual(armed.log, []);
    assert.equal(rootOf(r), clean(rootHex(E_SPEC)));
    assert.deepEqual(items(r), [want]);
  });
});

// ---------------------------------------------------------------------------------------------
// §6 One and Two

const ONE = hex(ONE_BYTES);
const TWO = hex(TWO_BYTES);
const ONE_SEL = () => selectionOf(ONE, [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]);
const labArgs = (edition: 1 | 2 = 1): [string, Value][] => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[edition])]];
const SUPPORT: Record<Snapshot, Record<"One" | "Two", { support: string[]; verdict: boolean }>> = {
  start: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
  withdraw: { One: { support: [ma], verdict: true }, Two: { support: [], verdict: false } },
  restore: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
};

describe("invocations §6: One and Two at Start, Withdraw and Restore", () => {
  const lab = (o: { name?: "One" | "Two"; snap?: Snapshot; edition?: 1 | 2; direct?: boolean; withhold?: number[] } = {}) => againstRunner({
    selection: () => o.name === "Two" ? selectionOf(TWO, [hex(POLICY)]) : o.direct === true ? selectionOf(ONE, [hex(POLICY)]) : ONE_SEL(),
    args: () => labArgs(o.edition), answers: ["verdicts"], candidates: ["support"], level: "replay",
    table: (log) => labTableOf(labOf(o.snap ?? "withdraw", o.withhold === undefined ? {} : { withhold: o.withhold }), log as Call[]),
    assignments: bindOf(),
  });
  test("each program and snapshot: the published root and child, the hand verdicts and support, fifteen decisions", () => {
    for (const name of ["One", "Two"] as const) {
      for (const snap of ["start", "withdraw", "restore"] as const) {
        const { r } = lab({ name, snap });
        const spec = name === "One" ? SIX_SPECS.one : SIX_SPECS.two;
        assert.equal(rootOf(r), clean(rootHex(spec)));
        assert.equal(sha(rootOf(r)), name === "One" ? SIX.one.digest : SIX.two.digest);
        assert.deepEqual(items(r).map((h) => sha(h)), [name === "One" ? SIX.oneChild.digest : SIX.twoChild.digest], `${name} ${snap}`);
        assert.deepEqual(items(r), [clean(oneChild(sha(rootOf(r))))]);
        const run = okRun(r);
        const e = SUPPORT[snap][name];
        assert.deepEqual(runResults(run).map((x) => enc(x.value)), [V12.verdicts(e.verdict)]);
        assert.equal(runDecisions(run), 15);
        const d0 = runDecision(run, 0);
        assert.ok(d0.kind === "execution");
        assert.deepEqual([d0.level, d0.recordCalls, d0.batch, d0.publications], ["replay", true, false, name === "One" ? [{ path: [], ref: ONE_PUB }] : []]);
      }
    }
  });
  test("change just the publication, then the edition: a third parent, then new child arguments", () => {
    const direct = lab({ direct: true }).r;
    assert.equal(sha(rootOf(direct)), SIX.direct.digest);
    assert.equal(sha(items(direct)[0]!), SIX.directChild.digest);
    const ed2 = lab({ edition: 2 }).r;
    assert.equal(sha(rootOf(ed2)), SIX.edition2.digest);
    assert.equal(items(ed2)[0], clean(oneChild(SIX.edition2.digest, gArg(ROSTER_2, "02"))));
    assert.equal(sha(items(ed2)[0]!), SIX.edition2Child.digest);
  });
  test("withhold 17 at Withdraw: both refuse incomplete at instructions[24], and the child entered at 1 survives in the trace", () => {
    for (const name of ["One", "Two"] as const) {
      const { r } = lab({ name, withhold: [17] });
      assert.ok(!r.outcome.ok);
      assert.deepEqual([r.outcome.reason, r.outcome.site], ["incomplete", [["instructions", 24]]]);
      assert.equal(sha(items(r)[0]!), name === "One" ? SIX.oneChild.digest : SIX.twoChild.digest);
      assert.equal(traceEntries(r.diagnostic!), 1);
      assert.throws(() => traceInstance(r.diagnostic!, 0), TypeError);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §8 Window

describe("invocations §8: Window, restrictions as given and reversed, under both selections", () => {
  const WINDOW_ROOT = clean(rootHex(EIGHT_SPECS.window));
  const PARENT_ITEM = clean(callHex(sha(WINDOW_ROOT), 2, [qBN]));
  const COMPARE0 = clean(callHex(sha(PARENT_ITEM), 0, [qBN]));
  const COMPARE1 = clean(callHex(sha(PARENT_ITEM), 1, [qBN]));
  test("by hand: Parent at 2 and Compare at 2/0 and 2/1, 147 octets each", () => {
    assert.deepEqual([unhex(PARENT_ITEM).length, sha(PARENT_ITEM)], [EIGHT.parent.octets, EIGHT.parent.digest]);
    assert.deepEqual([unhex(COMPARE0).length, sha(COMPARE0)], [EIGHT.compare0.octets, EIGHT.compare0.digest]);
    assert.deepEqual([unhex(COMPARE1).length, sha(COMPARE1)], [EIGHT.compare1.octets, EIGHT.compare1.digest]);
  });
  const reversed = RESTRICT.slice().reverse();
  const run = (answers: string[], restrictions: Restriction[], seen: Decision[]) => runCallsFor(
    selectionOf(WINDOW, [PARENT, COMPARE]), ARGS(), answers, [], "replay", false, null, fiveTable(five(), []), WINDOW_BIND,
    restrictions, (d: Decision) => (seen.push(d), true), new CallWork());
  test("identical decisions and bytes for each permutation; entries [2], [2,0], [2,1] or none", () => {
    for (const answers of [["original", "limited"], ["original"]]) {
      const a: Decision[] = [];
      const b: Decision[] = [];
      const ra = run(answers, RESTRICT, a);
      const rb = run(answers, reversed, b);
      assert.deepEqual(b, a);
      assert.equal(rootOf(ra), clean(rootHex(answers.length === 2 ? EIGHT_SPECS.window : EIGHT_SPECS.original)));
      assert.equal(rootOf(rb), rootOf(ra));
      assert.deepEqual(items(rb), items(ra));
      assert.equal(siteOf(ra.outcome as never), "ok");
      if (answers.length === 2) {
        assert.deepEqual(items(ra), [PARENT_ITEM, COMPARE0, COMPARE1]);
        assert.deepEqual(paths(ra), [[2], [2, 0], [2, 1]]);
        argumentsMatchRun(ra);
      } else {
        assert.deepEqual(items(ra), []);
      }
      // The older 4.7 entry: identical decisions apart from recordCalls, and identical root bytes.
      const c: Decision[] = [];
      const d: Decision[] = [];
      const bind = (rs: Restriction[], seen: Decision[]) => bindRoot(selectionOf(WINDOW, [PARENT, COMPARE]), ARGS(), answers, [], "replay", false,
        null, fiveTable(five(), []), WINDOW_BIND, rs, (x) => (seen.push(x), true), new RootWork());
      const bc = bind(RESTRICT, c);
      const bd = bind(reversed, d);
      assert.ok(bc.ok && bd.ok);
      assert.deepEqual(d, c);
      assert.equal(hex(rootBindingBytes(bc.binding)), rootOf(ra));
      assert.equal(hex(rootBindingBytes(bd.binding)), rootOf(ra));
      const { recordCalls, ...withoutRecord } = a[0] as Decision & { kind: "execution" };
      assert.equal(recordCalls, true);
      assert.deepEqual([withoutRecord, ...a.slice(1)], c);
    }
  });
  test("the impossible grandchild position fails binding under both selections, with no diagnostic", () => {
    const changed: Restriction[] = [RESTRICT[0]!, RESTRICT[1]!, [[2, 1], 1, [[1, 4]]]];
    for (const answers of [["original", "limited"], ["original"]]) {
      const r = run(answers, changed, []);
      assert.equal(siteOf(r.outcome as never), `invalid-binding [["instructions",2],["instructions",1],["slots",1]]`);
      assert.equal(r.diagnostic, null);
    }
  });
  test("the two Compare items against each other and a claim naming Window as parent", () => {
    const r = run(["original", "limited"], RESTRICT, []);
    const t = r.diagnostic!;
    const claim = (h: string) => {
      const d = decodeInvocation("call", unhex(h));
      assert.ok(d.ok);
      return d.identity;
    };
    const asWindow = [0, 1].map((k) => claim(clean(callHex(sha(WINDOW_ROOT), k, [qBN]))));
    assert.deepEqual([compareCall(t, 1, claim(COMPARE0)), compareCall(t, 2, claim(COMPARE1))], [true, true]);
    assert.deepEqual([compareCall(t, 1, claim(COMPARE1)), compareCall(t, 2, claim(COMPARE0))], [false, false]);
    assert.deepEqual([compareCall(t, 1, asWindow[0]!), compareCall(t, 2, asWindow[1]!)], [false, false]);
    assert.equal(compareCall(t, 0, claim(COMPARE0)), false);
  });
});
// ---------------------------------------------------------------------------------------------
// Controls of §§3, 4, 7 and 14

const R = () => pairValue(R_ARG);
/** A metadata column with routes that are read by the execution preflight but never called. */
const quiet = (spec: Parameters<typeof col>[0], armed?: Armed) => {
  const c = col(spec);
  const never = () => {
    armed?.log.push(`${spec.name} called`);
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...c, pins: never, lookup: never, answer: never } as unknown as ContextColumn;
};
const OK_T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));

describe("controls: no calls, a skipped call, a published import, sites at 2 and 7, zero arguments, computed values", () => {
  test("no calls: P directly; Relay with its call skipped (alpha alone)", () => {
    const a = againstRunner({ selection: () => selectionOf(hex(P), []), args: () => [["r", R()]], answers: ["keep"], level: "candidates", table: () => [] }).r;
    assert.deepEqual([traceEntries(a.diagnostic!), instanceEntry(a.diagnostic!, 0)], [0, null]);
    const relayArgs = (): [string, Value][] => [["z", pairValue(ar("00", "f5"))], ["r", R()]];
    const pTable = () => [quiet({ name: "S", source: "53" })];
    const skipped = againstRunner({
      selection: () => selectionOf(RELAY, [FILTER]), args: relayArgs, answers: ["alpha"], candidates: ["zulu"], level: "basis", table: pTable,
      assignments: [["s", [0]]],
    }).r;
    assert.equal(traceEntries(skipped.diagnostic!), 0);
    // Relay's call demanded: the computed relation f.rows is the child's argument, not r.
    const entered = againstRunner({
      selection: () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]), args: relayArgs, answers: ["late"],
      candidates: ["early"], level: "replay", table: pTable, assignments: [["s", [0]]],
    }).r;
    const only = pairValue(clean(ar(OK_T, ar(ar("f5")))));
    assert.deepEqual(items(entered), [clean(callHex(sha(rootOf(entered)), 1, [clean(ar(OK_T, ar(ar("f5"))))]))]);
    void only;
  });

  test("two sites at 2 and 7 of one import with equal arguments; zero arguments; a computed value; an unused typed empty relation", () => {
    const VAL_T = "01";
    const CHILD = clean(program({
      params: [decl.param("n", "value", VAL_T), decl.param("unused", "relation", I_T), decl.param("r", "relation", OK_T)],
      outputs: [decl.out("keep", OK_T, opd("r"))],
    }));
    const CHILD_IFACE = iface([decl.param("n", "value", VAL_T), decl.param("unused", "relation", I_T), decl.param("r", "relation", OK_T)], [], [port("keep", OK_T)]);
    const site = (name: string) => decl.ins(name, call("c", [arg("n", "value", X.literal("01", ar("03", "01"))), arg("unused", "relation", opd("e")), arg("r", "relation", opd("r"))], [], ["keep"]));
    const filler = (name: string) => decl.ins(name, I_.where(opd("r"), X.field(X.row, "ok")));
    const SITES = clean(program({
      params: [decl.param("r", "relation", OK_T), decl.param("e", "relation", I_T)],
      imports: [imp("c", sha(CHILD), CHILD_IFACE)],
      instructions: [filler("f0"), filler("f1"), site("s2"), filler("f3"), filler("f4"), filler("f5"), filler("f6"), site("s7")],
      outputs: [decl.out("a", OK_T, opd("s2", "keep")), decl.out("b", OK_T, opd("s7", "keep"))],
    }));
    const empty = pairValue(ar(I_T, ar()));
    const { r } = againstRunner({
      selection: () => selectionOf(SITES, [CHILD]), args: () => [["r", R()], ["e", empty]], answers: ["b", "a"], level: "candidates", table: () => [],
    });
    const root = rootOf(r);
    const args = [ar("01", ar("03", "01")), ar(I_T, ar()), clean(R_ARG)];
    assert.deepEqual(items(r), [clean(callHex(sha(root), 2, args)), clean(callHex(sha(root), 7, args))]);
    // The two items differ only at the instruction octet.
    const [x, y] = items(r).map(unhex);
    assert.deepEqual([...x!].flatMap((v, i) => (v === y![i] ? [] : [i])), [62]);
  });

  test("a previous call's port as an argument, and a child with zero arguments", () => {
    const OK_ROW = ar("0e", ar(ar(tx("ok"), "00")));
    const NONE = clean(program({ outputs: [decl.out("o", OK_T, opd("v", "rows"))], instructions: [decl.ins("v", ar(tx("values"), OK_ROW, ar(X.record(["ok", X.literal("00", "f5")]))))] }));
    const NONE_PARENT = clean(program({
      imports: [imp("none", sha(NONE), iface([], [], [port("o", OK_T)]))],
      instructions: [decl.ins("c", call("none", [], [], ["o"]))],
      outputs: [decl.out("o", OK_T, opd("c", "o"))],
    }));
    const zero = againstRunner({ selection: () => selectionOf(NONE_PARENT, [NONE]), args: () => [], answers: ["o"], level: "answer", table: () => [] }).r;
    assert.deepEqual(items(zero), [clean(callHex(sha(rootOf(zero)), 0, []))]);
    assert.equal(unhex(items(zero)[0]!).length, 28 + 34 + 1 + 1);
    // Queue-like: Scan's repeated port passed on to Echo at the root.
    const CHAIN = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
      imports: [imp("scan", sha(SCAN), iface([decl.param("keys", "relation", I_T)], [decl.slot("catalog")], [port("original", I_T), port("repeated", I_T)])),
        imp("echo", sha(ECHO16), iface([decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)], [], [port("kept", I_T)]))],
      instructions: [
        decl.ins("s", call("scan", [arg("keys", "relation", opd("keys"))], [src("catalog", "catalog")], ["repeated"])),
        decl.ins("e", call("echo", [arg("first", "relation", opd("s", "repeated")), arg("second", "relation", opd("keys"))], [], ["kept"])),
      ],
      outputs: [decl.out("o", I_T, opd("e", "kept"))],
    }));
    const { r } = againstRunner({
      selection: () => selectionOf(CHAIN, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: ["o"], level: "answer",
      table: (log) => [ctxColumn("C", 1, catalogStore("C", 1), log as Logged[], arm())], assignments: [["catalog", [0]]],
    });
    const root = rootOf(r);
    const scan = clean(callHex(sha(root), 0, [PAIR_X]));
    const echo = clean(callHex(sha(scan), 2, [PAIR_X, PAIR_EMPTY]));
    assert.deepEqual(items(r), [scan, echo, clean(callHex(sha(root), 1, [PAIR_X, PAIR_X]))]);
    assert.deepEqual(paths(r), [[0], [0, 2], [1]]);
  });
});

describe("controls: the cross-call contradiction and a correction inside a child", () => {
  test("§9's contradiction: Body and Proof are both entered with {(O1)}; the run refuses at 1/0 and keeps both entries", () => {
    const Q_PARAM = decl.param("q", "relation", I_T);
    const CALL = (name: string, imported: string) => decl.ins(name, call(imported, [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"]));
    const PARENT2 = clean(program({
      params: [Q_PARAM], slots: [decl.slot("s")],
      imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE), imp("Proof", sha(PROOF_PROGRAM), PROOF_IFACE)],
      instructions: [CALL("cb", "Body"), CALL("cp", "Proof")],
      outputs: [decl.out("zero", H_T, opd("cb", "result")), decl.out("one", PROOF_SET_T, opd("cp", "result"))],
    }));
    const contradictory = () => {
      const st = store();
      offer(st, Q0, EMPTY_H, []);
      offer(st, Q1, P_O1, [O1]);
      return st;
    };
    const qO1 = () => value(qValue([o1]));
    for (const answers of [["zero", "one"], ["one", "zero"]]) {
      const { r } = againstRunner({
        selection: () => selectionOf(PARENT2, [BODY_PROGRAM, PROOF_PROGRAM]), args: () => [["q", qO1()]], answers, level: "candidates",
        table: (log) => [declared(column("R", R_COORDS, contradictory(), log as Call[]))], assignments: [["s", [0]]],
      });
      assert.equal(siteOf(r.outcome as never), `incomplete [["instructions",1],["instructions",0]]`);
      const root = rootOf(r);
      const q = pair(I_T, ar(ar(bs(o1))));
      assert.deepEqual(items(r), [clean(callHex(sha(root), 0, [q])), clean(callHex(sha(root), 1, [q]))]);
    }
  });

  test("a correction inside a child called twice: computed value arguments, forwarded relations, and the same work as the runner", () => {
    const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
    const FIX_PARAMS = [decl.param("D", "relation", I_T), decl.param("roles", "relation", ROLES_T), decl.param("act", "value", "00")];
    const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
    const FIX_PORTS = [["survivors", I_T], ["causes", CAUSES_T], ["decisions", DECISIONS_T]] as const;
    const FIX = clean(program({
      params: FIX_PARAMS, slots: FIX_SLOTS,
      instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
      outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
    }));
    const FIX_IFACE = iface(FIX_PARAMS, FIX_SLOTS, FIX_PORTS.map(([l, t]) => port(l, t)));
    const fixCall = (name: string, d: string, act: boolean, selected: string[]) => decl.ins(name, call("fix",
      [arg("D", "relation", opd(d)), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(act))],
      [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], selected));
    const PARENT3 = clean(program({
      params: [decl.param("d1", "relation", I_T), decl.param("d2", "relation", I_T), decl.param("roles", "relation", ROLES_T)],
      slots: [decl.slot("maps"), decl.slot("changes")],
      imports: [imp("fix", sha(FIX), FIX_IFACE)],
      instructions: [fixCall("first", "d1", true, ["survivors", "decisions"]), fixCall("second", "d2", false, ["survivors", "causes"])],
      outputs: [decl.out("s1", I_T, opd("first", "survivors")), decl.out("s2", I_T, opd("second", "survivors")), decl.out("c2", CAUSES_T, opd("second", "causes"))],
    }));
    const ROLES = clean(ar(ROLES_T, ar(ar(tx("negates")))));
    const args = (): [string, Value][] => [["d1", value(qValue([mb, ma]))], ["d2", value(qValue([mb]))], ["roles", pairValue(ROLES)]];
    for (const level of ["answer", "candidates", "basis", "replay"] as const) {
      const { r } = againstRunner({
        selection: () => selectionOf(PARENT3, [FIX]), args, answers: ["s1", "s2"], candidates: level === "answer" ? [] : ["c2"], level,
        table: (log) => labTableOf(labOf("withdraw"), log as Call[], { order: ["M", "A"] }), assignments: [["maps", [0]], ["changes", [0, 1]]],
      });
      const root = rootOf(r);
      const d1 = pair(I_T, ar(...[mb, ma].sort().map((x) => ar(bs(x)))));
      const d2 = pair(I_T, ar(ar(bs(mb))));
      assert.deepEqual(items(r), [
        clean(callHex(sha(root), 0, [d1, ROLES, ar("00", "f5")])),
        clean(callHex(sha(root), 1, [d2, ROLES, ar("00", "f4")])),
      ], level);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §7 Connect and Loose, designations at every level, and the execution decision's coverage

describe("invocations §7: Connect at 05 and Loose at 01 enter no call; the same roots as 4.7", () => {
  test("Replay with contributors designated: the published roots, no entries, the runner's outputs, uses and work", () => {
    for (const [graphRoot, c, uses, spec] of [
      [CONNECT, CASE["05"], () => usesOf(CASE["05"]), SEVEN_SPECS.connect],
      [LOOSE, CASE["01"], () => looseUses(CASE["01"]), SEVEN_SPECS.loose],
    ] as const) {
      const { r } = againstRunner({
        selection: () => selectionOf(graphRoot, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
        table: (log) => looseTable(labFor(c, uses()), log as Call[]), assignments: connectBind(),
      });
      assert.equal(rootOf(r), clean(rootHex(spec)));
      assert.equal(traceEntries(r.diagnostic!), 0);
    }
  });
});

describe("designations, projections and the execution decision", () => {
  const scan = (o: { answers?: string[]; candidates?: string[]; level?: "answer" | "candidates" | "basis" | "replay"; batch?: boolean;
    deny?: (d: Decision) => boolean } = {}) => {
    const log: Logged[] = [];
    const a = arm();
    const { decide, seen } = decider(a, o.deny);
    const r = runCallsFor(selectionOf(SCAN, [ECHO16]), [["keys", KEYS()]], o.answers ?? ["repeated"], o.candidates ?? ["original"], o.level ?? "answer",
      o.batch ?? false, null, [ctxColumn("C", 2, catalogStore("C", 2), log, a)], [["catalog", [0]]], [], decide, new CallWork());
    a.on = true;
    return { r, log, seen };
  };
  test("mixed designations at every level: the root keeps the candidate, the observation shows it from Candidates up, the calls are the same", () => {
    const roots = new Set<string>();
    let calls: string[] | null = null;
    for (const level of ["answer", "candidates", "basis", "replay"] as const) {
      const { r } = scan({ level });
      const root = clean(rootHex({ pin: sha(SCAN), publications: [], args: [PAIR_X], outputs: [1], candidates: [0], level, at: null, batch: false,
        slots: [[component("C")]], restrictions: [] }));
      assert.equal(rootOf(r), root);
      roots.add(root);
      assert.equal(observationForm(r.outcome.observation), level === "answer" ? "answer" : "candidates");
      // Only the parent digest changes between levels: the arguments are the same.
      const args = items(r).map((h) => h.slice((28 + 34 + 1) * 2));
      calls ??= args;
      assert.deepEqual(args, calls);
    }
    assert.equal(roots.size, 4);
  });
  test("the older observed entry still stops locally at Basis and Replay", () => {
    for (const level of ["basis", "replay"]) {
      assert.throws(() => runProgramObserved(selectionGraph(selectionOf(SCAN, [ECHO16])), [["keys", KEYS()]], ["repeated"], level as "answer", null,
        [ctxColumn("C", 2, catalogStore("C", 2), [], arm())], [["catalog", [0]]], [], () => true), Unimplemented);
    }
  });
  test("a projection changes no identity: a Basis request disclosed as Answer keeps its Basis root and child", () => {
    const basis = scan({ level: "basis" }).r;
    const cand = scan({ level: "candidates" }).r;
    assert.ok(basis.outcome.ok && cand.outcome.ok);
    assert.equal(compareObservations(basis.outcome.observation, cand.outcome.observation, "candidates"), "equal");
    assert.notEqual(rootOf(basis), rootOf(cand));
    assert.ok(rootOf(basis).includes(tx("basis")));
    assert.notDeepEqual(items(basis), items(cand));
  });
  test("vary only batch, a publication and a candidate in turn; deny each in the execution decision", () => {
    const base = scan();
    const batch = scan({ batch: true });
    const noCandidate = scan({ candidates: [] });
    assert.ok(base.r.outcome.ok && batch.r.outcome.ok && noCandidate.r.outcome.ok);
    assert.equal(new Set([rootOf(base.r), rootOf(batch.r), rootOf(noCandidate.r)]).size, 3);
    for (const [name, o] of [["batch", { batch: true, deny: (d: Decision) => d.kind === "execution" && d.batch === true }],
      ["candidate", { deny: (d: Decision) => d.kind === "execution" && (d.candidates ?? []).length > 0 }]] as const) {
      const denied = scan(o);
      assert.equal(siteOf(denied.r.outcome as never), "invalid-binding []", name);
      assert.deepEqual([denied.r.diagnostic, denied.log, denied.seen.length], [null, [], 1]);
    }
    // A publication: C with K's publication of P at [0], then the same graph supplied directly.
    const withPub = () => selectionOf(hex(H), [hex(P)], [choiceOf([0n], BODY.KP, PIN.P)]);
    const run = (sel: ReturnType<typeof selectionOf>, deny: (d: Decision) => boolean) => runCallsFor(sel, [["r", pairValue(R_ARG)]], ["keep"], [], "answer",
      false, null, [], [], [], (d: Decision) => !deny(d), new CallWork());
    const pub = run(withPub(), () => false);
    const direct = run(selectionOf(hex(H), [hex(P)]), () => false);
    assert.notEqual(rootOf(pub), rootOf(direct));
    assert.notEqual(items(pub)[0], items(direct)[0]);
    const denied = run(withPub(), (d) => d.kind === "execution" && (d.publications ?? []).length > 0);
    assert.equal(siteOf(denied.outcome as never), "invalid-binding []");
    assert.equal(denied.diagnostic, null);
    assert.equal(siteOf(run(selectionOf(hex(H), [hex(P)]), (d) => d.kind === "execution" && (d.publications ?? []).length > 0).outcome as never), "ok");
  });
});

void [D_DIGEST, PAIR, component, decider, I_, SIX, PAIR_EMPTY, RESTRICT, ONE_SEL];
