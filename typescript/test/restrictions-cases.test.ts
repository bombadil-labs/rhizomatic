// Slice 3.43 (docs/alg2/3-43-restrictions.md), evidence 2–4: programs §§2–4 and 6, the policy call
// of program bytes §9, invocation E of invocations §2 at the binding level, program bytes §10
// through the new entry, structural restriction cases, ownership, inspection and the new limits.
//
// Programs, values, questions and responses are assembled by the hand encoder and signer of
// ./hand.ts and the fixtures beside it. Expected sites and decisions are derived by hand from the
// vectors and the brief in the comments beside each check.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ar, rec, REF_KEY_T, refKey, qHex, tx } from "./hand.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { sequenceSteps } from "../src/sequence.ts";
import {
  checkProgram, ProgramWork, runBinding, runCall, runChild, runColumns, runComponent, runDecision, runDecisions, runDeclared, runDeclaredAt,
  runDeclaredChild, runDeclaredInstances, runDerivation, runEntries, runEntry, runInstance, runInstanceAt, runInstanceDeclared,
  runInstanceInstruction, runInstances, runProgramContext, runProgramSlots, runRestriction, runRestrictions, runResults, runSequence,
  runSlot, runSlots, runStepColumn, runStepInstance, runStepInstruction, runStepPosition, runStepSlot,
  type Assignment, type ContextColumn, type Decision, type ProgramRun, type Restriction,
} from "../src/program.ts";
import { lowered, PROGRAM_LIMITS, runContextWith, runSymbolicContext } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { listed } from "./computed-fixture.ts";
import {
  arg, call, ECHO, ECHO_IFACE, EMPTY_H as EMPTY_HC, GATE, iface, imp, INSPECT, INSPECT_IFACE, POLICY, port, src, x, X_HEADERS, X_POINTERS, XB,
} from "./calls-fixture.ts";
import {
  callsFor, clean, COMPARE as COMPARE_10, decl, EMPTY_H, H_T, HEADERS_BN, HEADERS_N, hex, I_, I_T, mb, opd,
  KEY, PARENT as PARENT_10, PARENT_LABELS, program, X, Q10, Q18, Q19, Q8, Q_BN, Q_PARAM, sha, store, unhex, withdraw, type Call, type Store,
} from "./slots-fixture.ts";
import { gValue, LAB as LAB_FILE, qValue, standalone } from "./policy-fixture.ts";
import { bs, K, o1 } from "./hand.ts";
import { ASK, COMPARE, D, declared, E, five, M, PARENT, PARENT_IFACE, QDB, QDN, R, tableOf, WINDOW, type Five } from "./restrictions-fixture.ts";
import {
  answered, ARGS, BIND, BOTH, enc, entriesOf, go, graphOf, ins, lazyValue, missesOf, oracle, ORACLE, out, permitAll, ran, refusal, RESTRICT,
  ROOT, routeColumn, sitesOf, slotAt, slotsOf, value, WINDOW_GRAPH, type Scope,
} from "./restrictions-helpers.ts";
import { KX } from "./helpers/snapshots.ts";

const REPORT = standalone("06", bs(o1));
const G1 = gValue(sha(LAB_FILE("roster-1.cbor")), "01", [K]);
const X_REF = X.record(["ref", X.field(X.field(X.row, "value"), "ref")]);
/** A values item with no rows of type (ref Ref). */
const EMPTY_VALUES = ar(tx("values"), rec(["ref", "06"]), ar());
const LAB_AT: Scope = { source: "4c", revision: "01", boundary: "01" };

/** A catalog store: body(x) as given and optionally pointers(x), each with its own fresh coverage. */
function catalogStore(c: Scope, o: { body?: "supply" | "withhold" | "miss"; pointers?: "supply" | "withhold" } = {}): Store {
  const s = store();
  const bq = clean(qHex(c.source, c.revision, c.boundary, null, "body", REF_KEY_T, refKey(x)));
  if (o.body === "miss") listed(s, bq, EMPTY_HC, EMPTY_HC, []);
  else listed(s, bq, X_HEADERS, o.body === "withhold" ? null : X_HEADERS, o.body === "withhold" ? [] : [XB]);
  if (o.pointers !== undefined) {
    const pq = clean(qHex(c.source, c.revision, c.boundary, null, "pointers", REF_KEY_T, refKey(x)));
    listed(s, pq, X_POINTERS, o.pointers === "withhold" ? null : X_POINTERS, o.pointers === "withhold" ? [] : [XB]);
  }
  return s;
}
const bodyX = (c: Scope) => clean(qHex(c.source, c.revision, c.boundary, null, "body", REF_KEY_T, refKey(x)));

/** A decision lookup that denies exactly the listed [kind, path, ordinal] sites and permits everything else. */
function denying(...sites: [Decision["kind"], number[], number | null][]) {
  const seen: Decision[] = [];
  const decide = (d: Decision) => {
    seen.push(d);
    return !sites.some(([kind, p, o]) => d.kind === kind && JSON.stringify(d.path) === JSON.stringify(p) && ("ordinal" in d ? d.ordinal : null) === o);
  };
  return { decide, seen };
}

// ---------------------------------------------------------------------------------------------
// Programs §2: Inspect's undemanded pointers read

describe("programs §2 in a context: key flows at undemanded reads", () => {
  const parent = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present"]))],
    outputs: [decl.out("queue", I_T, opd("c", "present"))],
  }));
  const inspect = lazyValue(() => graphOf(INSPECT, []));
  const viaParent = lazyValue(() => graphOf(parent, [INSPECT]));
  const cols = (log: Call[]) => [routeColumn("C", LAB_AT, catalogStore(LAB_AT, { pointers: "withhold" }), log)];

  test("deny the key flow at Inspect's pointers read: present alone refuses at 2, through the parent at 0/2, sending no key", () => {
    const log: Call[] = [];
    const run = (g: ReturnType<typeof inspect>, labels: string[], bind: Assignment[], decide: (d: Decision) => boolean) =>
      refusal(runProgramContext(g, [["keys", KX()]], labels, null, cols(log), bind, [], decide));
    assert.equal(run(inspect(), ["present"], [["catalog", [0]]], denying(["key", [], 2]).decide), `invalid-binding ${ins(2)}`);
    assert.equal(run(viaParent(), ["queue"], [["evidence", [0]]], denying(["key", [0], 2]).decide), `invalid-binding ${ins(0, 2)}`);
    assert.deepEqual(log, []);
    // Authority restored: the missing pointers response alone does not stop either present-only selection.
    assert.equal(run(inspect(), ["present"], [["catalog", [0]]], permitAll().decide), "ok");
    assert.equal(run(viaParent(), ["queue"], [["evidence", [0]]], permitAll().decide), "ok");
    assert.deepEqual(answered(log), [bodyX(LAB_AT), bodyX(LAB_AT)]);
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §3: Echo's unused argument and a call with no arguments

describe("programs §3 in a context: argument disclosures", () => {
  const parent = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
    imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
    instructions: [
      decl.ins("body", I_.read("catalog", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X_REF)),
      decl.ins("c", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("seen", "rows"))], [], ["kept"])),
    ],
    outputs: [decl.out("original", I_T, opd("keys")), decl.out("repeated", I_T, opd("c", "kept"))],
  }));
  test("deny the argument flow to Echo: even original alone refuses at instructions[2] without a body request", () => {
    const log: Call[] = [];
    const g = graphOf(parent, [ECHO]);
    const cols = [routeColumn("C", LAB_AT, catalogStore(LAB_AT, { body: "withhold" }), log)];
    const o = denying(["argument", [], 2]);
    assert.equal(refusal(runProgramContext(g, [["keys", KX()]], ["original"], null, cols, [["catalog", [0]]], [], o.decide)), `invalid-binding ${ins(2)}`);
    assert.deepEqual(log, []);
    // The disclosure is decided even though Echo never reads second and the call has no slot.
    assert.deepEqual(o.seen.map((d) => d.kind), ["execution", "slot", "key", "argument"]);
    assert.deepEqual(out(runProgramContext(g, [["keys", KX()]], ["original"], null, cols, [["catalog", [0]]], [], permitAll().decide)), [["original", clean(qValue([x]))]]);
  });

  test("a call with no arguments still needs its disclosure decision; a denial belongs to that call", () => {
    const NONE = clean(program({
      params: [], instructions: [decl.ins("v", EMPTY_VALUES)], outputs: [decl.out("none", I_T, opd("v", "rows"))],
    }));
    assert.equal(refusal(checkProgram(unhex(NONE))), "ok");
    const caller = clean(program({
      params: [Q_PARAM], imports: [imp("none", sha(NONE), iface([], [], [port("none", I_T)]))],
      instructions: [decl.ins("c", call("none", [], [], ["none"]))],
      outputs: [decl.out("q", I_T, opd("q")), decl.out("none", I_T, opd("c", "none"))],
    }));
    const g = graphOf(caller, [NONE]);
    const o = permitAll();
    const run = ran(runProgramContext(g, ARGS(), ["q"], null, [], [], [], o.decide));
    assert.deepEqual(o.seen, [{ kind: "execution", path: [], pin: sha(caller), selection: ["q"] }, { kind: "argument", path: [], ordinal: 0 }]);
    assert.deepEqual([runDeclaredInstances(run), runInstances(run), runDeclared(run, 1).executed], [2, 1, null]);
    assert.equal(refusal(runProgramContext(g, ARGS(), ["q"], null, [], [], [], denying(["argument", [], 0]).decide)), `invalid-binding ${ins(0)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §4: authority across calls

describe("programs §4 in a context: authority across calls", () => {
  // The §2 parent selecting present in the call. Lab contains x; LabPublic excludes it (boundary 02).
  const parent = (callerSlot = "evidence") => clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", callerSlot)], ["present"]))],
    outputs: [decl.out("queue", I_T, opd("c", "present"))],
  }));
  const g = lazyValue(() => graphOf(parent(), [INSPECT]));
  const PUBLIC: Scope = { ...LAB_AT, boundary: "02" };
  const ARCHIVE: Scope = { source: "41", revision: "01", boundary: "01" };
  /** Lab 0, LabPublic 1, Private 2, Archive 3. */
  const cols = (log: Call[], o: { publicBody?: "miss" | "withhold"; archive?: "supply" | "withhold" } = {}) => [
    routeColumn("Lab", LAB_AT, catalogStore(LAB_AT), log),
    routeColumn("LabPublic", PUBLIC, catalogStore(PUBLIC, { body: o.publicBody ?? "miss" }), log),
    routeColumn("Private", { source: "50", revision: "01", boundary: "02" }, store(), log),
    routeColumn("Archive", ARCHIVE, catalogStore(ARCHIVE, { body: o.archive ?? "supply" }), log),
  ];
  const run = (o: { restrictions?: Restriction[]; bind?: Assignment[]; c?: ContextColumn[]; log?: Call[]; keys?: boolean; clock?: bigint | null | "missing";
    decide?: (d: Decision) => boolean } = {}) =>
    runProgramContext(g(), o.keys === false ? [] : [["keys", KX()]], ["queue"], o.clock === undefined ? null : o.clock, o.c ?? cols(o.log ?? []),
      o.bind ?? [["evidence", [0]]], o.restrictions ?? [], o.decide ?? permitAll().decide);

  test("Lab unchanged gives {(x)} from Lab; restricted to LabPublic with its covered miss gives ∅ from LabPublic", () => {
    const log: Call[] = [];
    assert.deepEqual(out(run({ log })), [["queue", clean(qValue([x]))]]);
    assert.deepEqual(answered(log), [bodyX(LAB_AT)]);
    const l2: Call[] = [];
    const r = ran(run({ log: l2, restrictions: [[[0], 0, [[0, 1]]]] }));
    assert.deepEqual(runResults(r).map((v) => enc(v.value)), [clean(qValue([]))]);
    assert.deepEqual(l2.filter((c) => c.kind === "answer").map((c) => [c.route, c.arg]), [["LabPublic", bodyX(PUBLIC)]]);
  });

  test("the same restriction with only Lab's response: incomplete at instructions[0]/instructions[0]", () => {
    assert.equal(refusal(run({ restrictions: [[[0], 0, [[0, 1]]]], c: cols([], { publicBody: "withhold" }) })), `incomplete ${ins(0, 0)}`);
  });

  test("a child revision s or its own effective time: invalid-binding at instructions[0]/slots[0]", () => {
    const c = cols([]);
    c[1] = routeColumn("LabPublic", { ...PUBLIC, revision: "02" }, store(), []);
    assert.equal(refusal(run({ c, restrictions: [[[0], 0, [[0, 1]]]] })), `invalid-binding ${slotAt([0], 0)}`);
    for (const override of [0n, null]) {
      assert.equal(refusal(run({ restrictions: [[[0], 0, [[0, 1]], override]] })), `invalid-binding ${slotAt([0], 0)}`);
      // An attempted override is refused even on an otherwise unchanged retention.
      assert.equal(refusal(run({ restrictions: [[[0], 0, [[0]], override]] })), `invalid-binding ${slotAt([0], 0)}`);
    }
  });

  test("narrowing the boundary but keeping the name Lab, written [0, j] with j Lab itself, fails at the child slot", () => {
    // The table cannot hold a second Lab with another boundary: one name, one position, one meaning.
    assert.equal(refusal(run({ restrictions: [[[0], 0, [[0, 0]]]] })), `invalid-binding ${slotAt([0], 0)}`);
    assert.throws(() => run({ c: [...cols([]), routeColumn("Lab", PUBLIC, store(), [])] }), TypeError);
  });

  test("a private component outside the parent binding fails at the child slot; a private caller slot is a static fault", () => {
    assert.equal(refusal(run({ restrictions: [[[0], 0, [[0, 2]]]] })), `invalid-binding ${slotAt([0], 0)}`);
    assert.equal(refusal(run({ restrictions: [[[0], 0, [[1]]]] })), `invalid-binding ${slotAt([0], 0)}`);
    assert.equal(refusal(checkProgram(unhex(parent("private")))), `invalid-program ${ins(0)}`);
  });

  test("an undefined component, then also no keys, then also no time mode: slots[0], parameters[0], root", () => {
    const bad: Assignment[] = [["evidence", [0, 9]]];
    assert.equal(refusal(run({ bind: bad })), `invalid-binding ${slotAt([], 0)}`);
    assert.equal(refusal(run({ bind: bad, keys: false })), `invalid-binding ${JSON.stringify([["parameters", 0]])}`);
    assert.equal(refusal(run({ bind: bad, keys: false, clock: "missing" })), `invalid-binding ${ROOT}`);
    assert.equal(refusal(run({ bind: [] })), `invalid-binding ${slotAt([], 0)}`);
    assert.equal(refusal(run({ decide: denying(["argument", [], 0]).decide })), `invalid-binding ${ins(0)}`);
  });

  test("evidence (Lab, Archive): passing Archive alone needs Archive's answer; an unauthorized combination fails at slots[0]", () => {
    const both: Assignment[] = [["evidence", [0, 3]]];
    const log: Call[] = [];
    assert.deepEqual(out(run({ bind: both, restrictions: [[[0], 0, [[1]]]], log })), [["queue", clean(qValue([x]))]]);
    assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.route), ["Archive"]);
    assert.equal(refusal(run({ bind: both, restrictions: [[[0], 0, [[1]]]], c: cols([], { archive: "withhold" }) })), `incomplete ${ins(0, 0)}`);
    // Each component is individually authorized; the combination is not.
    const decide = (d: Decision) => !(d.kind === "slot" && d.path.length === 0 && d.columns.length === 2);
    const l3: Call[] = [];
    assert.equal(refusal(run({ bind: both, decide, log: l3 })), `invalid-binding ${slotAt([], 0)}`);
    assert.equal(refusal(run({ bind: both, decide, restrictions: [[[0], 0, [[1]]]], log: l3 })), `invalid-binding ${slotAt([], 0)}`);
    assert.deepEqual(l3, []);
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §6: two names for one question, one comparison across calls

describe("programs §6 in a context: a refusal after a passing child", () => {
  const parent = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("first"), decl.slot("second")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [
      decl.ins("c0", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "first")], ["present"])),
      decl.ins("c1", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "second")], ["marked"])),
    ],
    outputs: [decl.out("p", I_T, opd("c0", "present")), decl.out("m", I_T, opd("c1", "marked"))],
  }));
  const g = lazyValue(() => graphOf(parent, [INSPECT]));
  const cols = (log: Call[], boundary = "01") => {
    const mirror: Scope = { ...LAB_AT, boundary };
    return [routeColumn("Lab", LAB_AT, catalogStore(LAB_AT), log), routeColumn("Mirror", mirror, catalogStore(mirror, { body: "miss" }), log)];
  };
  const run = (labels: string[], c: ContextColumn[]) =>
    runProgramContext(g(), [["keys", KX()]], labels, null, c, [["first", [0]], ["second", [1]]], [], permitAll().decide);

  test("Mirror at Lab's coordinates contradicts the first call: incomplete at instructions[1]/instructions[0] in either order", () => {
    for (const labels of [["p", "m"], ["m", "p"]]) {
      const log: Call[] = [];
      assert.equal(refusal(run(labels, cols(log))), `incomplete ${ins(1, 0)}`);
      assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.route), ["Lab", "Mirror"]);
    }
    // In isolation Mirror's empty answer stands; a separate narrower boundary lets both calls succeed.
    assert.deepEqual(out(run(["m"], cols([]))), [["m", clean(qValue([]))]]);
    assert.deepEqual(out(run(["p", "m"], cols([], "02"))), [["p", clean(qValue([x]))], ["m", clean(qValue([]))]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Program bytes §9: the value argument of a policy call

describe("program bytes §9 in a context: deny the value argument of the policy call", () => {
  test("Gate's call at instruction 1 discloses q and g; denying it refuses there before any request", () => {
    const g = graphOf(GATE, [POLICY]);
    const log: Call[] = [];
    const c = [routeColumn("R", { source: "52", revision: "01", boundary: "01" }, store(), log)];
    const o = denying(["argument", [], 1]);
    // Gate's parameters are report and g; the policy reads its slot s at two declared sites.
    const args: [string, ReturnType<typeof value>][] = [["report", value(REPORT)], ["g", value(G1)]];
    assert.equal(refusal(runProgramContext(g, args, ["before"], null, c, [["lab", [0]]], [], o.decide)), `invalid-binding ${ins(1)}`);
    assert.deepEqual(log, []);
    assert.deepEqual(o.seen.map((d) => [d.kind, d.path, "ordinal" in d ? d.ordinal : null]),
      [["execution", [], null], ["slot", [], 0], ["argument", [], 1]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Invocations §2: pass one narrowed source, at the binding level with no reads

describe("invocation E at the binding level", () => {
  // P has one indexed slot s and no read; its parent passes s to s. A grandchild variant calls a
  // program with P's interface at instruction 0, passing s to s.
  const P = clean(program({ params: [Q_PARAM], slots: [decl.slot("s")], outputs: [decl.out("keep", I_T, opd("q"))] }));
  const P_IFACE = iface([Q_PARAM], [decl.slot("s")], [port("keep", I_T)]);
  const parentOf = (child: string) => clean(program({
    params: [Q_PARAM], slots: [decl.slot("s")], imports: [imp("p", sha(child), P_IFACE)],
    instructions: [decl.ins("c", call("p", [arg("q", "relation", opd("q"))], [src("s", "s")], ["keep"]))],
    outputs: [decl.out("keep", I_T, opd("c", "keep"))],
  }));
  const MID = parentOf(P);
  const g = lazyValue(() => graphOf(parentOf(P), [P]));
  const g3 = lazyValue(() => graphOf(parentOf(MID), [MID, P]));
  // A (53, 01, trust 54,07) and B (52, 02, trust 54,08) with revisions 11 and 12; C narrows B to
  // boundary 03 and cutoffs [[1, −1, false]], inheriting source 52, revision 12 and trust (54,08).
  const AE: Scope = { source: "53", revision: "11", boundary: "01" };
  const BE = (revision = "12"): Scope => ({ source: "52", revision, boundary: "02" });
  const CE = (revision = "12"): Scope => ({ source: "52", revision, boundary: "03", cutoffs: [[1, -1n, false]] });
  const tableE = (o: { b?: string; c?: string; bChoice?: string; cChoice?: string } = {}) => [
    routeColumn("A", AE, store(), [], undefined, { choice: "07" }),
    routeColumn("B", BE(o.b), store(), [], undefined, { choice: o.bChoice ?? "08" }),
    routeColumn("C", CE(o.c), store(), [], undefined, { choice: o.cChoice ?? "08" }),
  ];
  const E_RESTRICT: Restriction[] = [[[0], 0, [[1, 2]]]];
  const run = (o: { graph?: ReturnType<typeof g>; c?: ContextColumn[]; restrictions?: Restriction[]; bind?: Assignment[]; decide?: (d: Decision) => boolean } = {}) =>
    runProgramContext(o.graph ?? g(), ARGS(qValue([])), ["keep"], 0n, o.c ?? tableE(), o.bind ?? [["s", [0, 1]]], o.restrictions ?? E_RESTRICT,
      o.decide ?? permitAll().decide);
  const childOf = (r: ProgramRun, d = 1) => runBinding(r, d, 0);

  test("the child receives only C, from root position 1; zero requests; the union (A,(B,A)) binds the same", () => {
    for (const bind of [[["s", [0, 1]]], [["s", [0, [1, 0]]]]] as Assignment[][]) {
      const o = permitAll();
      const r = ran(run({ bind, decide: o.decide }));
      assert.deepEqual([childOf(r).names, childOf(r).parents, childOf(r).restriction], [["C"], [1], 0]);
      assert.equal(sequenceSteps(runSequence(r)), 0);
      assert.deepEqual(o.seen.filter((d) => d.kind === "slot"), [
        { kind: "slot", path: [], ordinal: 0, columns: [0, 1], parents: null },
        { kind: "slot", path: [0], ordinal: 0, columns: [2], parents: [1] },
      ]);
      const c = runComponent(r, 1, 0, 0);
      assert.deepEqual([hex(c.source), hex(c.revision), hex(c.boundary), c.cutoffs, hex(c.trust.authority), hex(c.trust.choice), c.parent, c.narrowed],
        ["52", "12", "03", [[1, -1n, false]], "54", "08", 1, true]);
    }
  });

  test("B and C advance together to 13; B advancing alone while C stays at 12 fails at instructions[0]/slots[0]", () => {
    assert.equal(refusal(run({ c: tableE({ b: "13", c: "13" }) })), "ok");
    assert.equal(refusal(run({ c: tableE({ b: "13" }) })), `invalid-binding ${slotAt([0], 0)}`);
  });

  test("a new trust choice for B is inherited by C; C keeping the old choice fails at the child slot", () => {
    const r = ran(run({ c: tableE({ bChoice: "09", cChoice: "09" }) }));
    assert.equal(hex(runComponent(r, 1, 0, 0).trust.choice), "09");
    assert.equal(refusal(run({ c: tableE({ bChoice: "09" }) })), `invalid-binding ${slotAt([0], 0)}`);
  });

  test("retaining B unchanged as [[1]] passes B; no restrictions pass A and B; [[0],[1]] retains everything and fails", () => {
    assert.deepEqual(childOf(ran(run({ restrictions: [[[0], 0, [[1]]]] }))).names, ["B"]);
    assert.deepEqual([childOf(ran(run({ restrictions: [] }))).names, childOf(ran(run({ restrictions: [] }))).parents], [["A", "B"], [0, 1]]);
    assert.equal(refusal(run({ restrictions: [[[0], 0, [[0], [1]]]] })), `invalid-binding ${slotAt([0], 0)}`);
  });

  test("deny the combination of A and B: invalid-binding at slots[0] with zero requests", () => {
    assert.equal(refusal(run({ decide: (d) => !(d.kind === "slot" && d.path.length === 0) })), `invalid-binding ${slotAt([], 0)}`);
  });

  test("the grandchild: component 1 of the child slot does not exist; [[0]] retains everything and must be omitted", () => {
    assert.equal(refusal(run({ graph: g3(), restrictions: [...E_RESTRICT] })), "ok");
    assert.equal(refusal(run({ graph: g3(), restrictions: [...E_RESTRICT, [[0, 0], 0, [[1]]]] })), `invalid-binding ${slotAt([0, 0], 0)}`);
    assert.equal(refusal(run({ graph: g3(), restrictions: [...E_RESTRICT, [[0, 0], 0, [[0]]]] })), `invalid-binding ${slotAt([0, 0], 0)}`);
    const r = ran(run({ graph: g3() }));
    // The grandchild inherits C unchanged: position 0 from 0, then C from root position 1.
    assert.deepEqual(runDerivation(r, 2, 0, 0), [[2, 0, 0], [1, 0, 0], [0, 0, 1]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Program bytes §10 through the new entry, with no restrictions

describe("program bytes §10 unchanged through the context entry", () => {
  const g = lazyValue(() => graphOf(PARENT_10, [COMPARE_10]));
  const BIND10: Assignment[] = [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, 3]]];
  const plain = (w = withdraw(), log: Call[] = []) => [
    routeColumn("R", { source: "52", revision: "01", boundary: "01" }, w.R, log),
    routeColumn("E", { source: "45", revision: "01", boundary: "01" }, w.E, log),
    routeColumn("M", { source: "4d", revision: "02", boundary: "01" }, w.M, log),
    routeColumn("A", { source: "41", revision: "01", boundary: "01" }, w.A, log),
  ];
  test("the same results, sites, entries, misses and callbacks as runProgramSlots; fifteen decisions", () => {
    const labels = [...PARENT_LABELS];
    const w1 = withdraw();
    const l1: Call[] = [];
    const a = ran(runProgramSlots(g(), ARGS(), labels, null, plain(w1, l1), BIND10));
    const l2: Call[] = [];
    const o = permitAll();
    const b = ran(runProgramContext(g(), ARGS(), labels, null, plain(withdraw(), l2), BIND10, [], o.decide));
    assert.deepEqual(runResults(b).map((r) => enc(r.value)), runResults(a).map((r) => enc(r.value)));
    assert.deepEqual([sitesOf(b), entriesOf(b), missesOf(b)], [sitesOf(a), entriesOf(a), missesOf(a)]);
    assert.deepEqual(l2, l1);
    assert.deepEqual(l1, [...callsFor([["M", Q8], ["M", Q10]], w1.evidence), ...callsFor([["A", Q18], ["A", Q19]], w1.evidence)]);
    // Execution, four root slots, two calls, and per Compare two slots and two reads.
    assert.equal(o.seen.length, 1 + 4 + 2 + 2 * (2 + 2));
    for (let i = 0; i < runInstances(b); i += 1) {
      for (let j = 0; j < runSlots(b, i); j += 1) assert.deepEqual(runSlot(b, i, j), runSlot(a, i, j));
    }
  });
  test("viaMaps alone: back is declared, bound and decided but never entered", () => {
    const o = permitAll();
    const r = ran(runProgramContext(g(), ARGS(), ["viaMaps"], null, plain(), BIND10, [], o.decide));
    assert.deepEqual([runDeclaredInstances(r), runInstances(r), runDeclared(r, 2).executed, runDeclared(r, 2).path], [3, 2, null, [1]]);
    assert.deepEqual(o.seen.filter((d) => JSON.stringify(d.path) === "[1]").map((d) => [d.kind, "ordinal" in d ? d.ordinal : null]),
      [["slot", 0], ["slot", 1], ["key", 0], ["key", 2]]);
    // back's look is changes and its check is maps, unchanged.
    assert.deepEqual([runBinding(r, 2, 0).components, runBinding(r, 2, 1).components], [[2, 3], [2]]);
    assert.deepEqual(runCall(r, 0, 1), { executed: false });
  });
});

// ---------------------------------------------------------------------------------------------
// Structural restrictions over Window (evidence 3). Table R0 E1 A2 M3 D4, plus extras at 5 and on.

/** Window's table with extra columns appended after D, each over an empty store unless given. */
function wide(f: Five, log: Call[], extra: { name: string; at: Scope; meta?: Parameters<typeof declared>[1]; s?: Store }[]): ContextColumn[] {
  return [...tableOf(f, log), ...extra.map((e) => routeColumn(e.name, e.at, e.s ?? store(), log, undefined, e.meta ?? {}))];
}
const M_SCOPE: Scope = { source: "4d", revision: "02", boundary: "01" };
/** The restriction on Parent's changes slot alone, with maps kept as M and back's check narrowed. */
const changesTo = (retained: Restriction[2]): Restriction[] => [RESTRICT[0]!, [[2], 3, retained], RESTRICT[2]!];

describe("structural restrictions", () => {
  const atChanges = `invalid-binding ${slotAt([2], 3)}`;
  test("reordered or repeated retained positions, an out-of-range parent, an unknown or negative column: each at the child slot", () => {
    for (const retained of [[[1], [0]], [[0], [0]], [[1, D], [1]], [[2]], [[-1]], [[1, 5]], [[1, -1]], [[1, 9_007_199_254_740_991]], []] as Restriction[2][]) {
      const log: Call[] = [];
      assert.equal(refusal(go({ restrictions: changesTo(retained), log, labels: ["original"] })), atChanges, JSON.stringify(retained));
      assert.deepEqual(log, []);
    }
    // Negative zero is position 0.
    assert.equal(refusal(go({ restrictions: [[[2], 2, [[1]]], [[2], 3, [[-0], [1, D]]], RESTRICT[2]!] })), "ok");
  });

  test("a duplicate after narrowing: catalog (M,D) narrowed to D at 0 while keeping D at 1", () => {
    const bind: Assignment[] = [["lab", [R]], ["engineering", [E]], ["catalog", [M, D]]];
    assert.equal(refusal(go({ bind, restrictions: [[[2], 3, [[0, D], [1]]]], labels: ["original"] })), atChanges);
    // Duplicate restrictions on one existing slot fail at that slot, whatever their content.
    assert.equal(refusal(go({ restrictions: [...RESTRICT, [[2], 3, [[1, D]]]], labels: ["original"] })), atChanges);
  });

  test("source, revision, generation, profile, trust authority and trust choice: each change alone fails at the child slot", () => {
    const changes: [string, Scope, Parameters<typeof declared>[1]][] = [
      ["source", { ...D_SCOPE, source: "4e" }, {}],
      ["revision", { ...D_SCOPE, revision: "03" }, {}],
      ["generation", D_SCOPE, { generation: 3 }],
      ["profile", D_SCOPE, { profile: "preview.2" }],
      ["authority", D_SCOPE, { authority: "55" }],
      ["choice", D_SCOPE, { choice: "09" }],
    ];
    for (const [what, at, meta] of changes) {
      const cols = wide(five(), [], [{ name: "D2", at, meta }]);
      assert.equal(refusal(go({ cols, restrictions: changesTo([[1, 5]]), labels: ["original"] })), atChanges, what);
    }
    // A root component of another generation or profile fails at its own root slot.
    for (const meta of [{ generation: 1 }, { profile: "" }]) {
      const cols = tableOf(five(), []);
      cols[R] = declared(cols[R]!, meta);
      assert.equal(refusal(go({ cols, labels: ["original"] })), `invalid-binding ${slotAt([], 0)}`, JSON.stringify(meta));
    }
  });

  test("only the name fails; only the cutoffs or only the boundary narrows", () => {
    const named = wide(five(), [], [{ name: "Mx", at: M_SCOPE }]);
    assert.equal(refusal(go({ cols: named, restrictions: changesTo([[1, 5]]), labels: ["original"] })), atChanges);
    const cut = wide(five(), [], [{ name: "Mc", at: { ...M_SCOPE, cutoffs: [[1, 5n, false]] } }]);
    assert.equal(refusal(go({ cols: cut, restrictions: [RESTRICT[0]!, [[2], 3, [[1, 5]]]], labels: ["original"] })), "ok");
    assert.equal(refusal(go({ restrictions: changesTo([[1, D]]), labels: ["original"] })), "ok");
  });

  test("cutoffs replace, never append, at two levels: the signed question carries only the grandchild's list", () => {
    // changes: M → D1 (cutoffs c1); out's check: D1 → D2 (cutoffs c2, not extending c1).
    const c1 = [[1, 10n, false]] as const;
    const c2 = [[2, 5n, true]] as const;
    const log: Call[] = [];
    const cols = wide(five(), log, [
      { name: "D1", at: { ...M_SCOPE, cutoffs: c1 } },
      { name: "D2", at: { ...M_SCOPE, cutoffs: c2 } },
    ]);
    const o = permitAll();
    assert.throws(() => go({ cols, log, decide: o.decide, restrictions: [RESTRICT[0]!, [[2], 3, [[1, 5]]], [[2, 0], 1, [[0, 6]]]] }), /unlisted q at D2's pins/);
    const first = log.find((c) => c.route === "D2")!;
    assert.equal(first.arg, clean(qHex("4d", "02", "01", null, "body", REF_KEY_T, refKey(mb), c2)));
    assert.deepEqual(o.seen.filter((d) => d.kind === "slot" && d.parents !== null).map((d) => [d.path, (d as { columns: readonly number[] }).columns]),
      [[[2], [3]], [[2], [5]], [[2, 0], [6]]]);
  });

  test("two possible parents for one derived column: the chosen parent is kept in the decision and on inspection", () => {
    // catalog = (M, M5): both admit D. Narrow either position to D at Parent's changes.
    const M5: Scope = { ...M_SCOPE, boundary: "05" };
    for (const parent of [0, 1]) {
      const cols = wide(five(), [], [{ name: "M5", at: M5 }]);
      const o = permitAll();
      const r = ran(go({ cols, bind: [["lab", [R]], ["engineering", [E]], ["catalog", [M, 5]]], restrictions: [[[2], 3, [[parent, D]]]], decide: o.decide,
        labels: ["original"], args: [["q", value(qValue([]))]] }));
      assert.deepEqual(o.seen.find((d) => d.kind === "slot" && JSON.stringify(d.path) === "[2]" && d.ordinal === 3), slotDecision([2], 3, [D], [parent]));
      assert.deepEqual([runBinding(r, 1, 3).parents, runComponent(r, 1, 3, 0).parent], [[parent], parent]);
      assert.deepEqual(runDerivation(r, 1, 3, 0), [[1, 3, 0], [0, 2, parent]]);
    }
  });

  test("a structurally possible widening with a negative decision fails at the child slot", () => {
    const cols = wide(five(), [], [{ name: "W", at: { ...M_SCOPE, boundary: "00" } }]);
    const decide = (d: Decision) => !(d.kind === "slot" && d.columns.includes(5));
    assert.equal(refusal(go({ cols, decide, restrictions: changesTo([[1, 5]]), labels: ["original"] })), atChanges);
    assert.equal(refusal(go({ cols, restrictions: changesTo([[1, 5]]), labels: ["original"] })), "ok");
  });

  test("a restriction at an unused call is checked; an unknown path in any position is a root fault in either host order", () => {
    // Unknown: an empty path, a missing instruction, a non-call, a negative ordinal, a path through a read.
    for (const p of [[], [3], [1], [-1], [2, 2], [2, 0, 0]]) {
      for (const restrictions of [[...RESTRICT, [p, 0, [[0]]]], [[p, 0, [[0]]], ...RESTRICT]] as Restriction[][]) {
        assert.equal(refusal(go({ restrictions, labels: ["original"] })), `invalid-binding ${ROOT}`, JSON.stringify(p));
      }
    }
    // A missing child slot and an unknown path together: the root, in both orders.
    const mixed: Restriction[] = [[[2, 1], 2, [[0]]], [[1], 0, [[0]]]];
    assert.equal(refusal(go({ restrictions: mixed })), `invalid-binding ${ROOT}`);
    assert.equal(refusal(go({ restrictions: mixed.slice().reverse() })), `invalid-binding ${ROOT}`);
    // A missing child slot and a later slot fault: the call fault comes first, in both orders.
    const two: Restriction[] = [[[2, 1], 2, [[0]]], [[2], 3, [[0, D]]]];
    for (const restrictions of [two, two.slice().reverse()]) assert.equal(refusal(go({ restrictions })), `invalid-binding ${slotAt([2], 3)}`);
    const later: Restriction[] = [[[2, 1], 2, [[0]]], [[2, 1], 1, [[0, D]]]];
    for (const restrictions of [later, later.slice().reverse()]) assert.equal(refusal(go({ restrictions: [RESTRICT[0]!, RESTRICT[1]!, ...restrictions] })), `invalid-binding ${ins(2, 1)}`);
    // A negative slot ordinal at a valid path names no child slot.
    assert.equal(refusal(go({ restrictions: [...RESTRICT, [[2, 1], -1, [[0]]]] })), `invalid-binding ${ins(2, 1)}`);
  });

  test("empty keys: every decision is asked, no route is called, answer functions are still read for demanded reads", () => {
    const log: Call[] = [];
    const f = five();
    const reads: string[] = [];
    const cols = tableOf(f, log).map((c) => new Proxy(c, { get(t, k, rc) { if (k === "answer") reads.push(t.name); return Reflect.get(t, k, rc); } }));
    const o = oracle(ORACLE());
    const r = ran(go({ args: [["q", value(qValue([]))]], cols, decide: o.decide }));
    assert.equal(o.seen.length, 20);
    assert.deepEqual(log, []);
    assert.deepEqual(runResults(r).map((v) => enc(v.value)), [clean(EMPTY_H), clean(EMPTY_H)]);
    // A, M and D answer demanded reads; R and E never do.
    assert.deepEqual(reads, ["A", "M", "D"]);
  });
});

const D_SCOPE: Scope = { source: "4d", revision: "02", boundary: "03" };
const slotDecision = (p: number[], ordinal: number, columns: number[], parents: number[] | null): Decision => ({ kind: "slot", path: p, ordinal, columns, parents });

// ---------------------------------------------------------------------------------------------
// Ownership and host shapes (evidence 4)

/** A proxy that counts every property read of an object by key. */
function counted<T extends object>(target: T, counts: Map<string, number>, prefix: string): T {
  return new Proxy(target, {
    get(t, k, r) {
      if (typeof k === "string") counts.set(prefix + k, (counts.get(prefix + k) ?? 0) + 1);
      return Reflect.get(t, k, r);
    },
  });
}

describe("ownership", () => {
  test("each column field, trust field, route and restriction entry is read once; answer only where a read is demanded", () => {
    const counts = new Map<string, number>();
    const cols = tableOf(five(), []).map((c) => counted({ ...c, trust: counted({ ...c.trust }, counts, `${c.name}.trust.`) }, counts, `${c.name}.`));
    const restrictions = RESTRICT.map((r, i) => counted([counted([...r[0]], counts, `r${i}.path.`), r[1], counted(r[2].map((m, j) => counted([...m], counts, `r${i}.m${j}.`)), counts, `r${i}.retained.`)] as const, counts, `r${i}.`));
    ran(runProgramContext(WINDOW_GRAPH(), ARGS(), BOTH, null, cols, BIND, counted(restrictions as unknown as Restriction[], counts, "rs."), permitAll().decide));
    for (const name of ["R", "E", "A", "M", "D"]) {
      for (const f of ["name", "generation", "profile", "trust", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "trust.authority", "trust.choice"]) {
        assert.equal(counts.get(`${name}.${f}`), 1, `${name}.${f}`);
      }
      assert.equal(counts.get(`${name}.answer`) ?? 0, ["A", "M", "D"].includes(name) ? 1 : 0, `${name}.answer`);
    }
    for (const k of ["rs.length", "rs.0", "rs.1", "rs.2", "r0.length", "r0.0", "r0.1", "r0.2", "r2.path.length", "r2.path.0", "r2.path.1",
      "r1.retained.length", "r1.retained.0", "r1.m0.length", "r1.m0.0", "r1.m0.1"]) assert.equal(counts.get(k), 1, k);
    assert.equal(counts.get("r0.3"), undefined);
  });

  test("holes, inherited entries and malformed host shapes throw TypeError before any decision", () => {
    const never = () => assert.fail("no decision for a malformed input");
    const bad = (o: Parameters<typeof go>[0]) => assert.throws(() => go({ decide: never, ...o }), TypeError, JSON.stringify(o, (_, v) => typeof v === "bigint" ? `${v}n` : v instanceof Uint8Array ? hex(v) : v));
    const holey = [RESTRICT[0]!, , RESTRICT[2]!] as unknown as Restriction[];
    bad({ restrictions: holey });
    const inherited: Restriction[] = [];
    inherited.length = 1;
    Object.setPrototypeOf(inherited, [RESTRICT[0]]);
    bad({ restrictions: inherited });
    for (const r of [
      [[2]], [[2], 2], [[2], 2, [[1]], 0], [[2], 2, [[1]], 0n, 1], [[2.5], 2, [[1]]], [[2], "2", [[1]]], [[2], 2, [[1, 2, 3]]], [[2], 2, [[]]],
      [[2], 2, [1]], [[2], 2, [["1"]]], [[2], 2, [[1, 1.5]]], [[2], 2, [[1, -0.5]]], [{ 0: 2, length: 1 }, 2, [[1]]], [[2], 2, {}],
      [[2], 2, [[Number.MAX_SAFE_INTEGER + 1]]],
    ]) bad({ restrictions: [r as unknown as Restriction] });
    const pathHole = [2] as number[];
    pathHole.length = 2;
    bad({ restrictions: [[pathHole, 2, [[1]]]] });
    const f = five();
    const base = tableOf(f, []);
    for (const change of [
      { generation: 2.5 }, { generation: 2n }, { profile: 1 }, { trust: null }, { trust: { authority: unhex("54") } },
      { trust: { authority: new Uint8Array(), choice: unhex("08") } }, { trust: { authority: unhex("54"), choice: new Uint8Array() } },
      { trust: { authority: [0x54], choice: unhex("08") } }, { name: "\ud800" },
    ]) {
      const cols = base.slice();
      cols[R] = { ...base[R]!, ...change } as unknown as ContextColumn;
      bad({ cols });
    }
    const tableHole = base.slice();
    delete (tableHole as unknown as Record<number, unknown>)[4];
    bad({ cols: tableHole });
    // Duplicate names are host misuse, as in 3.42: two definitions of one name cannot be supplied.
    bad({ cols: [...base, { ...base[M]!, boundary: unhex("09") }] });
    for (const clock of ["Missing", 0]) bad({ clock: clock as never });
    assert.throws(() => runProgramContext(WINDOW_GRAPH(), ARGS(), BOTH, undefined as never, base, BIND, RESTRICT, never), TypeError);
    assert.throws(() => runProgramContext(WINDOW_GRAPH(), ARGS(), BOTH, null, base, BIND, RESTRICT, "permit" as never), TypeError);
  });

  test("changed host arrays and a replaced table entry during a decision leave the snapshot and the original routes in force", () => {
    const f = five();
    const log: Call[] = [];
    const cols = tableOf(f, log);
    const restrictions: Restriction[] = RESTRICT.map((r) => [[...r[0]], r[1], r[2].map((m) => [...m] as unknown as readonly [number, number])] as Restriction);
    const bind: Assignment[] = BIND.map(([s, u]) => [s, [...u as number[]]]);
    const decide = (d: Decision) => {
      if (d.kind === "execution") {
        (restrictions[1]![2] as unknown as number[][])[0] = [1];
        (bind[2]![1] as number[]).splice(0, 2, 3);
        cols[D] = routeColumn("Z", D_SCOPE, store(), log);
        cols.length = 2;
      }
      return true;
    };
    const r = ran(go({ cols, restrictions, bind, decide, log }));
    assert.deepEqual(runResults(r).map((v) => enc(v.value)), [clean(HEADERS_BN), clean(HEADERS_N)]);
    assert.deepEqual([...new Set(log.map((c) => c.route))], ["A", "M", "D"]);
    assert.deepEqual(runColumns(r), ["R", "E", "A", "M", "D"]);
  });

  test("a decision input cannot be altered: later inputs and the recorded decisions stay exact", () => {
    const od = oracle(ORACLE()).decide;
    const decide = (d: Decision) => {
      const ok = od(d);
      assert.equal(Reflect.set(d, "ordinal", 99), false);
      if ("columns" in d) assert.equal(Reflect.set(d.columns, 0, 99), false);
      assert.equal(Reflect.set(d.path, 0, 99), false);
      return ok;
    };
    const r = ran(go({ decide }));
    assert.deepEqual(Array.from({ length: runDecisions(r) }, (_, i) => runDecision(r, i)), ORACLE());
  });

  test("the choice getter cannot turn a different trust authority into the parent's", () => {
    const log: Call[] = [];
    const cols = tableOf(five(), log);
    const authority = unhex("55");
    cols[D] = { ...cols[D]!, trust: { authority, get choice() { authority[0] = 0x54; return unhex("08"); } } };
    // M uses 54. D was supplied under 55, so it cannot narrow M at Parent's changes slot.
    assert.equal(refusal(go({ cols })), `invalid-binding ${slotAt([2], 3)}`);
    assert.deepEqual(log, []);
  });

  test("the choice getter cannot erase a checked authority by shrinking its buffer", () => {
    const buffer = new ArrayBuffer(1, { maxByteLength: 2 });
    const authority = new Uint8Array(buffer);
    authority[0] = 0x54;
    const cols = tableOf(five(), []);
    cols[R] = { ...cols[R]!, trust: { authority, get choice() { buffer.resize(0); return unhex("08"); } } };
    const run = ran(go({ cols }));
    assert.equal(hex(runComponent(run, 0, 0, 0).trust.authority), "54");
  });

  test("trust byte views: the intrinsic extent of an offset view with a shadowed length, and a Buffer", () => {
    const view = new Uint8Array([0x00, 0x54, 0x00]).subarray(1, 2);
    Object.defineProperty(view, "length", { value: 7 });
    const cols = tableOf(five(), []);
    cols[R] = { ...cols[R]!, trust: { authority: view, choice: Buffer.from([0x08]) } };
    const m = new ProgramWork();
    const r = ran(go({ cols, meter: m }));
    assert.equal(m.trustOctets, 10);
    const c = runComponent(r, 0, 0, 0);
    assert.deepEqual([hex(c.trust.authority), hex(c.trust.choice), c.trust.choice instanceof Buffer], ["54", "08", false]);
    // Changing the supplied bytes after the run changes nothing held.
    view[0] = 0x99;
    assert.equal(hex(runComponent(r, 0, 0, 0).trust.authority), "54");
  });

  test("exceptions propagate: from a decision, from a route getter after binding; no route was called before", () => {
    const boom = new Error("pins getter");
    const log: Call[] = [];
    const cols = tableOf(five(), log);
    cols[D] = new Proxy(cols[D]!, { get(t, k, r) { if (k === "pins") throw boom; return Reflect.get(t, k, r); } });
    const o = oracle(ORACLE());
    assert.throws(() => go({ cols, log, decide: o.decide }), (e) => e === boom);
    // Every decision came first; no route ran.
    assert.equal(o.seen.length, 20);
    assert.deepEqual(log, []);
  });

  test("forged handles and meters throw TypeError; a run without a context has no declared instances", () => {
    const cols = tableOf(five(), []);
    assert.throws(() => runProgramContext({} as never, ARGS(), BOTH, null, cols, BIND, RESTRICT, permitAll().decide), TypeError);
    assert.throws(() => runProgramContext(WINDOW_GRAPH(), ARGS(), BOTH, null, cols, BIND, RESTRICT, permitAll().decide, {} as never), TypeError);
    for (const f of [runDecisions, runDeclaredInstances, runRestrictions] as ((r: ProgramRun) => number)[]) assert.throws(() => f({} as ProgramRun), TypeError);
    const plain = ran(runProgramSlots(WINDOW_GRAPH(), ARGS(), ["original"], null, cols, BIND));
    for (const f of [runDecisions, runDeclaredInstances, runRestrictions] as ((r: ProgramRun) => number)[]) assert.throws(() => f(plain), TypeError);
    assert.throws(() => runBinding(plain, 0, 0), TypeError);
  });

  test("invalid inspection positions throw RangeError", () => {
    const r = ran(go());
    const bad: (() => unknown)[] = [
      () => runDecision(r, 20), () => runDecision(r, -1), () => runDecision(r, 0.5), () => runDeclared(r, 4), () => runDeclaredChild(r, 0, 0),
      () => runDeclaredChild(r, 0, 3), () => runDeclaredAt(r, [1]), () => runDeclaredAt(r, [2, 2]), () => runInstanceDeclared(r, 4),
      () => runBinding(r, 0, 3), () => runBinding(r, 4, 0), () => runComponent(r, 0, 2, 2), () => runDerivation(r, 3, 2, 0),
      () => runStepPosition(r, 4, 1), () => runStepPosition(r, 5, 0), () => runRestriction(r, 3),
    ];
    for (const f of bad) assert.throws(f, RangeError, f.toString());
  });

  test("re-entry and reuse: a run inside a decision is independent; two runs ask every decision again", () => {
    const outer = oracle(ORACLE());
    const outerDecide = outer.decide;
    let inner: string | null = null;
    const decide = (d: Decision) => {
      if (outer.seen.length === 5 && inner === null) inner = refusal(go({ decide: oracle(ORACLE()).decide }));
      return outerDecide(d);
    };
    assert.equal(refusal(go({ decide })), "ok");
    assert.equal(inner, "ok");
    const all = permitAll();
    ran(go({ decide: all.decide }));
    ran(go({ decide: all.decide }));
    assert.equal(all.seen.length, 40);
  });

  test("inspection returns fresh copies", () => {
    const r = ran(go());
    const d = runDecision(r, 9) as unknown as { columns: number[]; parents: number[]; path: number[] };
    d.columns[0] = 0;
    d.parents[0] = 0;
    d.path[0] = 9;
    assert.deepEqual(runDecision(r, 9), ORACLE()[9]);
    const b = runBinding(r, 3, 1);
    b.components[0] = 0;
    b.parents![0] = 5;
    assert.deepEqual([runBinding(r, 3, 1).components, runBinding(r, 3, 1).parents], [[D], [0]]);
    const c = runComponent(r, 3, 1, 0);
    c.source[0] = 0;
    c.cutoffs.push([0, 0n, false]);
    c.trust.choice[0] = 0;
    assert.deepEqual([hex(runComponent(r, 3, 1, 0).source), runComponent(r, 3, 1, 0).cutoffs, hex(runComponent(r, 3, 1, 0).trust.choice)], ["4d", [], "08"]);
    const x0 = runRestriction(r, 2);
    x0.path[0] = 0;
    x0.retained[0]![0] = 7;
    assert.deepEqual(runRestriction(r, 2), { path: [2, 1], slot: 1, retained: [[0, D]], declared: 3 });
    const p = runDeclared(r, 3).path;
    p[0] = 0;
    assert.deepEqual(runDeclared(r, 3).path, [2, 1]);
    const chain = runDerivation(r, 3, 1, 0);
    chain[0]![0] = 0;
    assert.deepEqual(runDerivation(r, 3, 1, 0)[0], [3, 1, 0]);
  });

  test("inspection with every decision and data function armed: nothing is decided, evaluated or asked", () => {
    let armed = false;
    const guard = () => { if (armed) assert.fail("an armed function was called during inspection"); };
    const f = five();
    const log: Call[] = [];
    const cols = [
      routeColumn("R", { source: "52", revision: "01", boundary: "01" }, f.R, log, guard),
      routeColumn("E", { source: "45", revision: "01", boundary: "01" }, f.E, log, guard),
      routeColumn("A", { source: "41", revision: "01", boundary: "01" }, f.A, log, guard),
      routeColumn("M", M_SCOPE, f.M, log, guard),
      routeColumn("D", D_SCOPE, f.D, log, guard),
    ];
    const r = ran(go({ cols, decide: (d) => { guard(); void d; return true; } }));
    armed = true;
    for (let i = 0; i < runDecisions(r); i += 1) runDecision(r, i);
    for (let d = 0; d < runDeclaredInstances(r); d += 1) {
      const x0 = runDeclared(r, d);
      assert.equal(runDeclaredAt(r, x0.path), d);
      for (let j = 0; j < runBinding(r, d, 0).components.length + 0 && j < 1; j += 1) void j;
      const slots = runSlots(r, x0.executed!);
      for (let j = 0; j < slots; j += 1) {
        const b = runBinding(r, d, j);
        assert.deepEqual(runSlot(r, x0.executed!, j).components, b.components);
        for (let i = 0; i < b.components.length; i += 1) { runComponent(r, d, j, i); runDerivation(r, d, j, i); }
      }
      assert.equal(runInstanceDeclared(r, x0.executed!), d);
      void runInstance(r, x0.executed!);
    }
    for (let t = 0; t < sequenceSteps(runSequence(r)); t += 1) {
      runStepSlot(r, t);
      runStepInstance(r, t);
      runStepInstruction(r, t);
      runInstanceInstruction(r, runStepInstance(r, t), runStepInstruction(r, t));
      for (let d = 0; d < entriesOf(r)[t]!.length; d += 1) { runStepColumn(r, t, d); runStepPosition(r, t, d); }
    }
    for (let e = 0; e < runEntries(r); e += 1) runEntry(r, e);
    for (let i = 0; i < runRestrictions(r); i += 1) runRestriction(r, i);
    void runCall(r, 0, 2);
    void runChild(r, 0, 2);
    void runInstanceAt(r, [2, 1]);
    void runColumns(r);
    void missesOf(r);
    void slotsOf(r);
  });

  test("a symbolic run through the context entry returns an outcome and never a handle", () => {
    const cols = tableOf(five(), []);
    assert.deepEqual(runSymbolicContext(WINDOW_GRAPH(), ARGS(), BOTH, null, cols, BIND, RESTRICT, permitAll().decide, (ref) => ref), { ok: true });
    assert.deepEqual(runSymbolicContext(WINDOW_GRAPH(), ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, () => false, (ref) => ref),
      { ok: false, reason: "invalid-binding", site: [] });
  });
});

// ---------------------------------------------------------------------------------------------
// Limits (docs/alg2/3-43-restrictions.md, "Work")

const limited = (o: Partial<typeof PROGRAM_LIMITS>) => lowered({ ...PROGRAM_LIMITS, ...o });
const seqLimits = (o: Partial<typeof LIMITS> & { useOctets?: number; uses?: number; widths?: number }): SequenceLimits => ({
  joint: { ...LIMITS, demands: o.demands ?? LIMITS.demands, candidates: o.candidates ?? LIMITS.candidates, octets: o.octets ?? LIMITS.octets },
  useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
  ...(o.uses === undefined ? {} : { uses: o.uses }),
  ...(o.widths === undefined ? {} : { widths: o.widths }),
});
const lim = (o: { limits?: Partial<typeof PROGRAM_LIMITS>; seq?: SequenceLimits; restrictions?: unknown; cols?: ContextColumn[]; log?: Call[];
  decide?: (d: Decision) => boolean; labels?: string[]; meter?: ProgramWork }) =>
  runContextWith(WINDOW_GRAPH(), ARGS(), o.labels ?? BOTH, null, o.cols ?? tableOf(five(), o.log ?? []), BIND, o.restrictions ?? RESTRICT,
    o.decide ?? permitAll().decide, o.meter ?? new ProgramWork(), limited(o.limits ?? {}), o.seq ?? DEFAULT_SEQUENCE_LIMITS);

describe("limits", () => {
  test("the new defaults, which can only be lowered", () => {
    assert.deepEqual([PROGRAM_LIMITS.restrictions, PROGRAM_LIMITS.pathOrdinals, PROGRAM_LIMITS.retained, PROGRAM_LIMITS.trustOctets, PROGRAM_LIMITS.comparisonOctets],
      [1_024, 16_384, 16_384, 1_048_576, 67_108_864]);
    assert.throws(() => limited({ restrictions: 1_025 }), TypeError);
    assert.throws(() => limited({ comparisonOctets: 67_108_865 }), TypeError);
  });

  test("restrictions, path ordinals and retained members: exact fits and the first excess, before reading entries", () => {
    const never = () => assert.fail("decided past a limit");
    const trap = <T extends object>(t: T, key: string) => new Proxy(t, { get(o, k, r) { if (k === key) assert.fail(`read ${key}`); return Reflect.get(o, k, r); } });
    assert.equal(refusal(lim({ limits: { restrictions: 3 } })), "ok");
    assert.throws(() => lim({ limits: { restrictions: 2 }, restrictions: trap([...RESTRICT], "0"), decide: never }), ExecutionLimit);
    assert.equal(refusal(lim({ limits: { pathOrdinals: 4 } })), "ok");
    assert.throws(() => lim({ limits: { pathOrdinals: 3 }, restrictions: [RESTRICT[0], RESTRICT[1], [trap([2, 1], "0"), 1, [[0, D]]]], decide: never }), ExecutionLimit);
    assert.equal(refusal(lim({ limits: { retained: 3 } })), "ok");
    assert.throws(() => lim({ limits: { retained: 2 }, restrictions: [RESTRICT[0], RESTRICT[1], [[2, 1], 1, trap([[0, D]], "0")]], decide: never }), ExecutionLimit);
    // The defaults: 1,024 restrictions, 16,384 path ordinals and 16,384 retained members fit (as root faults); one more stops.
    const unknown = (k: number): Restriction[] => Array.from({ length: k }, () => [[9], 0, [[0]]]);
    assert.equal(refusal(lim({ restrictions: unknown(1_024) })), `invalid-binding ${ROOT}`);
    assert.throws(() => lim({ restrictions: unknown(1_025), decide: never }), ExecutionLimit);
    assert.equal(refusal(lim({ restrictions: [[new Array(16_384).fill(9), 0, [[0]]]] })), `invalid-binding ${ROOT}`);
    assert.throws(() => lim({ restrictions: [[new Array(16_385).fill(9), 0, [[0]]]], decide: never }), ExecutionLimit);
    assert.equal(refusal(lim({ restrictions: [[[9], 0, Array.from({ length: 16_384 }, () => [0])]] })), `invalid-binding ${ROOT}`);
    assert.throws(() => lim({ restrictions: [[[9], 0, Array.from({ length: 16_385 }, () => [0])]], decide: never }), ExecutionLimit);
  });

  test("trust octets: ten fit over five columns and nine stop before any copy; 1,048,576 fit at the default", () => {
    const m = new ProgramWork();
    assert.equal(refusal(lim({ limits: { trustOctets: 10 }, meter: m })), "ok");
    assert.equal(m.trustOctets, 10);
    const m9 = new ProgramWork();
    assert.throws(() => lim({ limits: { trustOctets: 9 }, meter: m9, decide: () => assert.fail("decided") }), ExecutionLimit);
    // Four columns charged; the fifth stops before its octets are copied.
    assert.equal(m9.trustOctets, 8);
    const big = (n: number) => {
      const cols = tableOf(five(), []);
      cols[R] = declared(cols[R]!, { authority: "54".repeat(n - 1 - 8), choice: "08" });
      return cols;
    };
    // R holds n − 8 octets and the other four columns hold 2 each.
    assert.equal(refusal(lim({ cols: big(1_048_576) })), "ok");
    assert.throws(() => lim({ cols: big(1_048_577) }), ExecutionLimit);
  });

  test("comparison octets: 164 fit, 163 stop, even though each comparison alone fits; repeats count", () => {
    const m = new ProgramWork();
    assert.equal(refusal(lim({ limits: { comparisonOctets: 164 }, meter: m })), "ok");
    assert.equal(m.comparisonOctets, 164);
    const log: Call[] = [];
    assert.throws(() => lim({ limits: { comparisonOctets: 163 }, log }), ExecutionLimit);
    assert.deepEqual(log, []);
    // A failed narrowing at j = the parent column itself is still charged before it is judged.
    const m2 = new ProgramWork();
    assert.equal(refusal(lim({ restrictions: [[[2], 3, [[1, M]]]], meter: m2 })), `invalid-binding ${slotAt([2], 3)}`);
    assert.equal(m2.comparisonOctets, 39 + 39 + 4);
  });

  test("declared instances: four fit; three stop before any decision", () => {
    assert.equal(refusal(lim({ limits: { instances: 4 } })), "ok");
    assert.throws(() => lim({ limits: { instances: 3 }, decide: () => assert.fail("decided") }), ExecutionLimit);
  });

  test("the run's totals in §11: every one fits exactly and one short stops", () => {
    const fits = { widths: 6, uses: 11, useOctets: 979, demands: 6, candidates: 27, octets: 7_195 };
    assert.equal(refusal(lim({ seq: seqLimits(fits) })), "ok");
    for (const k of Object.keys(fits) as (keyof typeof fits)[]) {
      assert.throws(() => lim({ seq: seqLimits({ ...fits, [k]: fits[k] - 1 }) }), ExecutionLimit, k);
    }
    // The widths are the restricted ones: without restrictions every slot of both Compares is catalog's (A,M), 2 + 4 × 2 = 10.
    const log: Call[] = [];
    assert.throws(() => lim({ seq: seqLimits({ widths: 5 }), log }), ExecutionLimit);
    assert.deepEqual(log, []);
    assert.equal(refusal(lim({ seq: seqLimits({ widths: 10 }), restrictions: [] })), "ok");
    assert.throws(() => lim({ seq: seqLimits({ widths: 9 }), restrictions: [] }), ExecutionLimit);
  });

  test("known and computed uses across calls with widths reduced by restrictions", () => {
    // Known: read 0 on q, 2 keys × 2 = 4, before any callback. Computed: 2/0/0 adds 2, 2/0/2 adds 2,
    // 2/1/0 adds 2 and 2/1/2 adds 1, each at its own read.
    const run = (uses: number) => {
      const f = five();
      const log: Call[] = [];
      assert.throws(() => runContextWith(WINDOW_GRAPH(), ARGS(), BOTH, null, tableOf(f, log), BIND, RESTRICT, permitAll().decide, new ProgramWork(),
        PROGRAM_LIMITS, seqLimits({ uses })), ExecutionLimit, `${uses}`);
      return { log, f };
    };
    assert.deepEqual(run(3).log, []);
    const read0 = (f: Five) => callsFor([["A", Q18], ["M", Q8], ["A", Q19], ["M", Q10]], f.evidence);
    for (const uses of [4, 5, 6, 7]) {
      const r = run(uses);
      assert.deepEqual(r.log, read0(r.f), `${uses}`);
    }
    for (const uses of [8, 9, 10]) {
      const r = run(uses);
      assert.deepEqual(r.log, [...read0(r.f), ...callsFor([["D", QDB], ["D", QDN]], r.f.evidence)], `${uses}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The root, uncalled imports and nested runs

describe("the root and the declared tree", () => {
  test("a standalone plan with imports fails at imports[0] before any decision", () => {
    const plan = checkProgram(unhex(WINDOW));
    assert.ok(plan.ok);
    assert.equal(refusal(runProgramContext(plan.plan, ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, () => assert.fail("decided"))),
      `invalid-program ${JSON.stringify([["imports", 0]])}`);
  });

  test("execution denial, a missing clock, an unknown path and the 3.42 root faults precede every parameter fault", () => {
    const noArgs: [string, ReturnType<typeof value>][] = [];
    const root = `invalid-binding ${ROOT}`;
    // The execution decision comes first and covers the selection as supplied, even an invalid one.
    const o = permitAll();
    assert.equal(refusal(go({ args: noArgs, labels: ["nothing"], decide: o.decide })), root);
    assert.deepEqual(o.seen, [{ kind: "execution", path: [], pin: sha(WINDOW), selection: ["nothing"] }]);
    for (const variation of [
      { decide: () => false }, { clock: "missing" as const }, { restrictions: [...RESTRICT, [[], 0, [[0]]] as Restriction] }, { labels: [] },
      { labels: ["original", "original"] }, { bind: [...BIND, ["archive", [0]]] as Assignment[] }, { args: [["q", value(Q_BN)], ["extra", value(Q_BN)]] as [string, ReturnType<typeof value>][] },
    ]) {
      assert.equal(refusal(go({ args: noArgs, ...variation })), root, JSON.stringify(Object.keys(variation)));
    }
    assert.equal(refusal(go({ args: noArgs })), `invalid-binding ${JSON.stringify([["parameters", 0]])}`);
    // A missing parameter precedes a root slot fault; a root slot fault precedes any later decision.
    const p = permitAll();
    assert.equal(refusal(go({ bind: BIND.slice(1), decide: p.decide })), `invalid-binding ${slotAt([], 0)}`);
    assert.deepEqual(p.seen.map((d) => d.kind), ["execution"]);
  });

  test("an uncalled import creates no declared instance and no decision", () => {
    const withEcho = clean(program({
      params: [Q_PARAM],
      slots: [decl.slot("lab"), decl.slot("engineering"), decl.slot("catalog")],
      imports: [imp("pair", sha(PARENT), PARENT_IFACE), imp("echo", sha(ECHO), ECHO_IFACE)],
      instructions: [decl.ins("h", I_.read("catalog", "body", opd("q"))), decl.ins("ids", I_.project(opd("h", "rows"), KEY)), ASK],
      outputs: [decl.out("original", H_T, opd("h", "rows")), decl.out("limited", H_T, opd("ask", "viaChanges"))],
    }));
    const g = graphOf(withEcho, [PARENT, COMPARE, ECHO]);
    const o = permitAll();
    const r = ran(runProgramContext(g, ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, o.decide));
    assert.equal(runDeclaredInstances(r), 4);
    assert.equal(o.seen.length, 20);
    assert.deepEqual(runResults(r).map((v) => enc(v.value)), [clean(HEADERS_BN), clean(HEADERS_N)]);
  });

  test("entry 5 from each declared path: the entered instance, its reads and the shared entry", () => {
    const r = ran(go());
    for (const [p, slot, uses] of [[[2, 0], 1, [[2, 1]]], [[2, 1], 0, [[3, 1]]], [[2, 1], 1, [[4, 0]]]] as [number[], number, number[][]][]) {
      const d = runDeclaredAt(r, p);
      const instance = runDeclared(r, d).executed!;
      assert.equal(runInstanceDeclared(r, instance), d);
      assert.equal(runInstanceAt(r, p), instance);
      // The test searches the five steps; the run itself links each step to its instance and slot.
      const steps = Array.from({ length: 5 }, (_, t) => t).filter((t) => runStepInstance(r, t) === instance && runStepSlot(r, t) === slot);
      const found = steps.flatMap((t) => entriesOf(r)[t]!.map((e, dm) => [e, t, dm]).filter(([e]) => e === 5).map(([, t2, dm]) => [t2, dm]));
      assert.deepEqual(found, uses, JSON.stringify(p));
      assert.deepEqual(runBinding(r, d, slot).names, ["D"]);
    }
  });

  test("nested runs on one meter keep independent budgets", () => {
    const m = new ProgramWork();
    const limits = lowered({ ...PROGRAM_LIMITS, comparisonOctets: 164, restrictions: 3 });
    let inner = "";
    const decide = (d: Decision) => {
      if (d.kind === "argument" && inner === "") {
        inner = refusal(runContextWith(WINDOW_GRAPH(), ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, permitAll().decide, m, limits));
      }
      return true;
    };
    assert.equal(refusal(runContextWith(WINDOW_GRAPH(), ARGS(), BOTH, null, tableOf(five(), []), BIND, RESTRICT, decide, m, limits)), "ok");
    assert.equal(inner, "ok");
    assert.deepEqual([m.comparisonOctets, m.restrictions, m.executionDecisions], [328, 6, 2]);
  });
});
