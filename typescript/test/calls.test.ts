// Slice 3.41 (docs/alg2/3-41-calls.md): check programs with imports and calls, resolve a root pin
// against a supplied table, and run the lab policy at two call sites with one comparison. Program
// bytes §§1–2, 5–7 and 9 and programs §§2–3, 5 and 6 (vectors/alg2/).
//
// Every program, argument, result, request and response below is assembled by the hand encoder
// and signer of ./hand.ts, ./policy-fixture.ts and ./calls-fixture.ts, or sliced from committed
// vector files by CBOR heads. The first block checks each published length and digest before any
// witness call. Expected sites, instances, steps, entries and counts are derived by hand from the
// vectors, in the comments beside each check. Every callback is keyed and logged.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { demandAt } from "../src/demands.ts";
import { encodeRequest } from "../src/request.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { sequenceEntry, sequenceStep, sequenceSteps } from "../src/sequence.ts";
import { contributorsAt, inspectStrict, strictMisses } from "../src/strict.ts";
import { decodeValue, encodeValue, type Value } from "../src/value.ts";
import {
  checkProgram, graphImport, graphProgram, graphPrograms, programBytes, programImport, programImportCount, programInstruction, programPin, ProgramWork,
  resolveProgram, runCall, runChild, runGraph, runInstance, runInstanceAt, runInstanceInstruction, runInstanceOperand, runInstances,
  runInstruction, runPlan, runProgram, runResults, runSequence, runStepInstance, runStepInstruction,
  type ProgramGraph, type ProgramRun, type ResolveProgramResult, type RunProgramResult,
} from "../src/program.ts";
import { checkProgramWith, lowered, PROGRAM_LIMITS, resolveProgramWith, resolveSymbolic, runProgramWith, runSymbolic } from "../src/internal/program.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "../src/internal/sequence.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ar, bodyHex, bs, clean, e, hex, K, O1, o1, POINTER_T, rec, REF_KEY_T, sha, tg, tx, unhex } from "./hand.ts";
import {
  bodyQ, bodyResp, column, decl, gValue, hr, I_, I_T, LAB, offer, OK_FIELD, OK_T, opd, program, PROGRAM_P, PROGRAM_Q, qValue,
  standalone, store, support, verdicts, X, H_T, V_T, W_T, type Call, type Store,
} from "./policy-fixture.ts";
import {
  arg, BODY_IFACE, BODY_PROGRAM, call, callsAt, catQ, ECHO, ECHO_IFACE, EMPTY_H, EMPTY_P, FORK, gate, GATE, GATE_FORK, H_O1, iface, imp,
  INSPECT, INSPECT_IFACE, outer, OUTER, OUTER_FORK, P_IFACE, P_O1, P_PARAMS, PARENT_P, PARENT_Q, parentOf, PIN_FORK, PIN_P, PIN_POLICY,
  PIN_Q, POLICY, POLICY_IFACE, port, PROOF_IFACE, PROOF_PROGRAM, PROOF_SET_T, Q0, Q1, Q_PARAM, R_COORDS, section, src, table, twice, TWICE,
  TWICE_FORK, withdrawStore, X_HEADERS, X_POINTERS, XB, x, type Cat,
} from "./calls-fixture.ts";
import { listed } from "./computed-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Published values, by hand

const REFS = [1, 2, 3].map((i) => sha(LAB(`roster-${i}.cbor`))) as [string, string, string];
const G = { 1: gValue(REFS[0], "01", [K]), 2: gValue(REFS[1], "02", [K]), 3: gValue(REFS[2], "03", []) } as const;
type Edition = 1 | 2 | 3;
const REPORT = standalone("06", bs(o1));

const TABLE: [string, string, number, string][] = [
  ["Gate", GATE, 755, "9b472320a91de4db5a604d39634ddfd9f034ea935f0d5aed0b6e1a57fea6351c"],
  ["Twice", TWICE, 1_163, "d58e8e7eaa6d4009a040d236c113c64bd808b97bb967a414c76adbbcf0de88da"],
  ["Outer", OUTER, 1_010, "1e505807b1823f164f5348825147db716513af1879a4270183357b734181e819"],
  ["Gate with fork", GATE_FORK, 755, "076efe1ff69bcd4d3fdd16c9b584c0ca26f7a22884e759e646f8cbf71c345d5d"],
  ["Twice with fork", TWICE_FORK, 1_163, "2c1bfa9bd53190b91ad95c324ebbdc95dd103e19e6221672ab0867d0c28f5fc9"],
  ["Outer with fork", OUTER_FORK, 1_010, "5bf330a84b593f15c78e54d0a499b6e70176a324f1a3a0b756b6cff068e8a586"],
  ["Parent of P", PARENT_P, 195, "5432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe8ecf0ab4"],
  ["Parent of Q", PARENT_Q, 195, "a14d68708f8412153401cb89c5cb0995ed442ffe9e5a32487401fd9179985a84"],
  ["policy", POLICY, 937, "97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18"],
  ["fork", FORK, 942, "798d44bf44d15e4f31a2c96e34c0b4f5492b8273fd985c22e765e80ced99ea97"],
  ["d, verdicts at 01 and 02", verdicts([o1]), 179, "35d20855b5ce250bc23c48c561e0c9d48328cca7bfe7181cdf529d5996cd93fc"],
  ["w, support at 01", support([o1], REFS[0]), 223, "83307787589c55e3bc56cfcc02a2868cb573ff94a15bc35d26f966aae7649004"],
  ["w, support at 02", support([o1], REFS[1]), 223, "10ce1b3e4b1e52c500b2b1e938b0f5b2143c96c0a64eac68175dca8e506d3729"],
  ["d at 03", verdicts([]), 106, "7327c8aa7647f2749b059a06fbb2e937dba22ec3af6de1a73c317c463df4ad9f"],
  ["w at 03", support([], REFS[2]), 116, "4424edad257ec94c1e8fdf4b538a19c5ee7709547c3bb9aa7d1fbf15370e58d3"],
  ["fork support at 03", support([o1], REFS[2]), 223, "f0a2bae064d41faf0bd77e506ef82d2ed3d7a6a5c1c916f9d58b01207a59e3b2"],
  ["h at 01 and 02", H_O1, 251, "618e7d0ecd2a2ca8dd05e9589847b7a4eca09fb370eec9c50c1f88c3fea43f88"],
  ["empty H", EMPTY_H, 130, "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948"],
  ["q", qValue([o1]), 76, "c26a41e1ac98cd3d711705b13818f9710ac7e347f6b2667318c050bdb3ce5bb0"],
];
const pub = (name: string) => clean(TABLE.find((t) => t[0] === name)![1]);
/** before or after at an edition, and support at an edition, under the original policy or its fork. */
const verdictAt = (ed: Edition, fork = false) => ((ed === 3) === fork ? pub("d, verdicts at 01 and 02") : pub("d at 03"));
const supportAt = (ed: Edition, fork = false) =>
  fork ? (ed === 3 ? pub("fork support at 03") : clean(support([], REFS[ed - 1]!))) : ed === 3 ? pub("w at 03") : pub(`w, support at 0${ed}`);

describe("program bytes §§2 and 9, by hand", () => {
  test("every published length and digest, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    // The four pins of §2 all differ.
    assert.equal(new Set([PIN_P, PIN_Q, sha(PARENT_P), sha(PARENT_Q)]).size, 4);
  });
  test("One and Two share the prefix Gate keeps: parameters, the lab slot, the import and instructions 0 and 1", () => {
    for (const i of [3, 4, 5]) assert.deepEqual(section("one.cbor", i), section("two.cbor", i));
    assert.deepEqual(section("one.cbor", 6).slice(0, 2), section("two.cbor", 6).slice(0, 2));
    // The import pins the committed policy file.
    assert.ok(section("one.cbor", 5)[0]!.includes(PIN_POLICY));
    assert.equal(hex(LAB("policy.cbor")), POLICY);
    // The interface written in that import is the policy's own declarations.
    assert.ok(section("one.cbor", 5)[0]!.endsWith(clean(POLICY_IFACE)));
  });
  test("the 179 question octets of one child: body and proof of O1 at R", () => {
    assert.equal(unhex(Q0).length + unhex(Q1).length, 179);
  });
});

// ---------------------------------------------------------------------------------------------
// Helpers

const value = (h: string): Value => {
  const d = decodeValue(unhex(h));
  assert.ok(d.ok, "a hand value decodes");
  return d.value;
};
const enc = (v: Value) => hex(encodeValue(v).bytes);
type Outcome = RunProgramResult | ResolveProgramResult | { ok: true } | { ok: false; reason: string; site?: unknown };
const refusal = (r: Outcome) => (r.ok ? "ok" : `${r.reason}${"site" in r ? " " + JSON.stringify(r.site) : ""}`);
/** A site written as in the vectors: 1/0 is instructions[1]/instructions[0]. */
const path = (...steps: (readonly [string, number])[]) => JSON.stringify(steps);
const ins = (...ks: number[]) => path(...ks.map((k) => ["instructions", k] as const));
const at = (section: string, ...ks: number[]) => path(...ks.map((k) => [section, k] as const));
const ROOT = "[]";
const check = (h: string) => refusal(checkProgram(unhex(h)));
/** Resolve the root's own pin against a table of hand items. */
const resolveIn = (root: string, items: readonly string[], extra: readonly (readonly [string, readonly string[]])[] = [], meter = new ProgramWork()) =>
  resolveProgram(unhex(sha(root)), table(items, extra).lookup, meter);
const graphOf = (root: string, items: readonly string[], meter = new ProgramWork()): ProgramGraph => {
  const r = resolveIn(root, [root, ...items], [], meter);
  assert.ok(r.ok, `resolves: ${refusal(r)}`);
  return r.graph;
};
const ran = (r: RunProgramResult): ProgramRun => {
  assert.ok(r.ok, `run succeeds: ${refusal(r)}`);
  return r.run;
};
const out = (r: RunProgramResult) => runResults(ran(r)).map((v) => [v.label, enc(v.value)]);
const twiceArgs = (g: Edition, next: Edition): [string, Value][] => [["report", value(REPORT)], ["g", value(G[g])], ["next", value(G[next])]];
const R = (s: Store, log: Call[], armed = false) => [column("R", R_COORDS, s, log, armed)];
/** The vector path of each step: its instance's call path, then its instruction. */
const sitesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) =>
  [...runInstance(run, runStepInstance(run, t)).path, runStepInstruction(run, t)].join("/"));
const entriesOf = (run: ProgramRun) => Array.from({ length: sequenceSteps(runSequence(run)) }, (_, t) => sequenceEntry(runSequence(run), t, 0));

// ---------------------------------------------------------------------------------------------
// §2: a program that calls the filter

describe("program bytes §2: the parents of P and Q", () => {
  const rows = () => value(standalone(OK_T, ar(ar("f4"), ar("f5"))));
  const empty = () => value(standalone(OK_T, "80"));
  test("each parent checks alone, resolves with its child and keeps the child's row; all four agree on empty input", () => {
    for (const parent of [PARENT_P, PARENT_Q]) assert.equal(check(parent), "ok");
    const gp = graphOf(PARENT_P, [PROGRAM_P]);
    const gq = graphOf(PARENT_Q, [PROGRAM_Q]);
    assert.equal(out(runProgram(gp, [["r", rows()]], ["keep"], null, []))[0]![1], clean(standalone(OK_T, ar(ar("f5")))));
    assert.equal(out(runProgram(gq, [["r", rows()]], ["keep"], null, []))[0]![1], clean(standalone(OK_T, ar(ar("f4")))));
    for (const g of [gp, gq]) assert.equal(out(runProgram(g, [["r", empty()]], ["keep"], null, []))[0]![1], clean(standalone(OK_T, "80")));
    // The graph: two bodies, the root first, its import resolved to the child with the child's own pin.
    assert.equal(graphPrograms(gp), 2);
    assert.equal(hex(programPin(graphProgram(gp, 0))), sha(PARENT_P));
    assert.equal(graphImport(gp, 0, 0), 1);
    assert.equal(hex(programPin(graphProgram(gp, 1))), PIN_P);
    assert.equal(programImportCount(graphProgram(gp, 0)), 1);
    assert.equal(programImportCount(graphProgram(gp, 1)), 0);
    const f = programImport(graphProgram(gp, 0), 0);
    assert.deepEqual([f.name, hex(f.pin), f.parameters.map((p) => p.name), f.slots, f.ports.map((p) => p.name)], ["p", PIN_P, ["r"], [], ["keep"]]);
  });
  test("the call: its import, its relation argument, no sources and the one label", () => {
    const plan = graphProgram(graphOf(PARENT_P, [PROGRAM_P]), 0);
    const c = programInstruction(plan, 0);
    assert.equal(c.operation, "call");
    assert.deepEqual(c.call, {
      import: 0, arguments: [{ name: "r", kind: "relation", operand: { kind: "parameter", parameter: 0 }, expression: null, parameters: [] }],
      sources: [], callers: [], labels: ["keep"], results: [c.result],
    });
    assert.deepEqual(c.operands, [{ kind: "parameter", parameter: 0 }]);
  });
});

// ---------------------------------------------------------------------------------------------
// §5 and §6: refusals and order of a resolution

describe("program bytes §§5–6: refusals at resolution", () => {
  const truncate = (h: string) => h.slice(0, -2);
  const gen3 = (h: string) => {
    // Generation is the octet after the array head and the 19-octet domain item: 88 72 <18 octets> 02.
    assert.equal(h.slice(40, 42), "02");
    return h.slice(0, 40) + "03" + h.slice(42);
  };
  const badCall = (pin: string) => parentOf(pin, { argKind: "value" });

  test("§5: the parent alone is standalone valid; without P its evaluation fails at imports[0]", () => {
    assert.equal(check(PARENT_P), "ok");
    assert.equal(refusal(resolveIn(PARENT_P, [PARENT_P])), `invalid-program ${at("imports", 0)}`);
    // Running the standalone plan has no table at all: as with the child missing.
    const plan = checkProgram(unhex(PARENT_P));
    assert.ok(plan.ok);
    assert.equal(refusal(runProgram(plan.plan, [["r", value(standalone(OK_T, "80"))]], ["keep"], null, [])), `invalid-program ${at("imports", 0)}`);
  });
  test("§5: Q at P's pin, or P and Q both under it, fail at imports[0]; P twice is one copy", () => {
    assert.equal(refusal(resolveIn(PARENT_P, [PARENT_P], [[PIN_P, [PROGRAM_Q]]])), `invalid-program ${at("imports", 0)}`);
    for (const pair of [[PROGRAM_P, PROGRAM_Q], [PROGRAM_Q, PROGRAM_P]]) {
      assert.equal(refusal(resolveIn(PARENT_P, [PARENT_P], [[PIN_P, pair]])), `invalid-program ${at("imports", 0)}`);
    }
    assert.equal(refusal(resolveIn(PARENT_P, [PARENT_P, PROGRAM_P, PROGRAM_P])), "ok");
  });
  test("§5: a faulty call with a generation 3 child is unsupported at imports[0]; with a truncated child, invalid-encoding", () => {
    assert.equal(check(badCall(PIN_P)), `invalid-program ${at("instructions", 0)}`);
    const g3 = gen3(PROGRAM_P);
    assert.equal(refusal(resolveIn(badCall(sha(g3)), [badCall(sha(g3)), g3])), `unsupported ${at("imports", 0)}`);
    const cut = truncate(PROGRAM_P);
    assert.equal(refusal(resolveIn(badCall(sha(cut)), [badCall(sha(cut)), cut])), "invalid-encoding");
  });
  test("§5: an omitted child beside an unrelated malformed entry fails at imports[0]; the entry is never read", () => {
    const t = table([PARENT_P], [["00".repeat(32), ["ff"]]]);
    assert.equal(refusal(resolveProgram(unhex(sha(PARENT_P)), t.lookup)), `invalid-program ${at("imports", 0)}`);
    assert.deepEqual(t.log, [sha(PARENT_P), PIN_P]);
  });
  test("§5: argument kind, a repeated label and both orders of parameters and ports", () => {
    assert.equal(check(parentOf(PIN_P, { argKind: "value" })), `invalid-program ${at("instructions", 0)}`);
    assert.equal(check(parentOf(PIN_P, { selected: ["keep", "keep"] })), `invalid-program ${at("instructions", 0)}`);
    // A child declaring z then a, with ports y then b, all of one row type.
    const zParams = [decl.param("z", "relation", OK_T), decl.param("a", "relation", OK_T)];
    const ports = [port("y", OK_T), port("b", OK_T)];
    const caller = (args: string[], selected: string[]) => program({
      params: P_PARAMS, imports: [imp("c", "11".repeat(32), iface(zParams, [], ports))],
      instructions: [decl.ins("k", call("c", args, [], selected))],
      outputs: [decl.out("o", OK_T, opd("k", selected[0]!))],
    });
    const za = [arg("z", "relation", opd("r")), arg("a", "relation", opd("r"))];
    assert.equal(check(caller(za, ["y", "b"])), "ok");
    assert.equal(check(caller(za.slice().reverse(), ["y", "b"])), `invalid-program ${at("instructions", 0)}`);
    assert.equal(check(caller(za, ["b", "y"])), `invalid-program ${at("instructions", 0)}`);
    assert.equal(check(caller(za, ["b"])), "ok");
  });
  test("§6: the empty expected interface is invalid even standalone; so is a duplicate port or a shared parameter and slot name", () => {
    const empty = program({ params: P_PARAMS, imports: [imp("p", PIN_P, iface([], [], []))], outputs: [decl.out("keep", OK_T, opd("r"))] });
    assert.deepEqual([unhex(empty).length, sha(empty)], [118, "f1e6296175d514d394d4c6de05c0fac140c8f3073a7f9aa8296b91c3a66253f2"]);
    assert.equal(check(empty), `invalid-program ${at("imports", 0)}`);
    const dup = program({ params: P_PARAMS, imports: [imp("p", PIN_P, iface(P_PARAMS, [], [port("keep", OK_T), port("keep", OK_T)]))], outputs: [decl.out("keep", OK_T, opd("r"))] });
    assert.equal(check(dup), `invalid-program ${at("imports", 0)}`);
    const shared = program({ params: P_PARAMS, imports: [imp("p", PIN_P, iface(P_PARAMS, [decl.slot("r")], [port("keep", OK_T)]))], outputs: [decl.out("keep", OK_T, opd("r"))] });
    assert.equal(check(shared), `invalid-program ${at("imports", 0)}`);
  });
  test("an expected Set(Bool) port fails at the import even when unused or repeated by the child", () => {
    const flags = ar("0d", "00");
    const child = program({ params: P_PARAMS, outputs: [decl.out("keep", flags, opd("r"))] });
    assert.equal(sha(child), "558f5eac26d0590e079d19bb49d1a7a9ed29bb008d770e867bf192f3ca96b3f9");
    const imports = [imp("p", sha(child), iface(P_PARAMS, [], [port("keep", flags)]))];
    const unused = program({ params: P_PARAMS, imports, outputs: [decl.out("keep", OK_T, opd("r"))] });
    const used = program({
      params: P_PARAMS, imports,
      instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r"))], [], ["keep"]))],
      outputs: [decl.out("keep", flags, opd("c", "keep"))],
    });
    const fault = `invalid-program ${at("imports", 0)}`;
    for (const parent of [unused, used]) {
      assert.equal(check(parent), fault);
      assert.equal(refusal(resolveIn(parent, [parent, child])), fault);
    }
  });
  test("tuple rows can pass through a declared import port", () => {
    const type = ar("0d", ar("0f", ar("00")));
    const params = [decl.param("r", "relation", type)];
    const child = program({ params, outputs: [decl.out("keep", type, opd("r"))] });
    const parent = program({
      params, imports: [imp("p", sha(child), iface(params, [], [port("keep", type)]))],
      instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r"))], [], ["keep"]))],
      outputs: [decl.out("keep", type, opd("c", "keep"))],
    });
    const rows = standalone(type, ar(ar("f5")));
    assert.equal(check(parent), "ok");
    assert.deepEqual(out(runProgram(graphOf(parent, [child]), [["r", value(rows)]], ["keep"], null, [])), [["keep", clean(rows)]]);
  });
  test("§6: P with a null in its output has no interface; a well-shaped missing operand fails inside the child", () => {
    const withNull = clean(PROGRAM_P).replace(clean(decl.out("keep", OK_T, opd("f", "rows"))), "84" + clean(decl.out("keep", OK_T, opd("f", "rows"))).slice(2) + "f6");
    assert.deepEqual([unhex(withNull).length, sha(withNull)], [111, "6805a3caa83bb5c4c4d56164230e5b4b409c2ee003e03f3a3d46128f977d1b12"]);
    assert.equal(check(withNull), `invalid-program ${at("outputs", 0)}`);
    const parent = parentOf(sha(withNull));
    assert.equal(sha(parent), "3cd866bc4155f4f70b4b5bf92ff6e7b3ae785784b792281e9e7969e95b2d27fb");
    assert.equal(refusal(resolveIn(parent, [parent, withNull])), `invalid-program ${at("imports", 0)}`);
    const missing = clean(program({ params: P_PARAMS, instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))], outputs: [decl.out("keep", OK_T, opd("missing", "rows"))] }));
    const p2 = parentOf(sha(missing));
    assert.equal(refusal(resolveIn(p2, [p2, missing])), `invalid-program ${path(["imports", 0], ["outputs", 0])}`);
  });
  test("a malformed relation operand leaves no child interface even with three output items", () => {
    for (const bad of ["f6", "80", ar(tx("")), ar(tx("f"), "f6"), ar(tx("f"), tx("rows"), tx("extra"))]) {
      const child = clean(program({ params: P_PARAMS, outputs: [decl.out("keep", OK_T, bad)] }));
      const parent = parentOf(sha(child));
      assert.equal(check(child), `invalid-program ${at("outputs", 0)}`);
      assert.equal(refusal(resolveIn(parent, [parent, child])), `invalid-program ${at("imports", 0)}`);
    }
  });
  test("§6: a generation 3 import then a truncated one: framing every reachable item comes first", () => {
    const g3 = gen3(PROGRAM_P);
    const cut = truncate(PROGRAM_Q);
    const two = program({
      params: P_PARAMS, imports: [imp("a", sha(g3), P_IFACE), imp("b", sha(cut), P_IFACE)], outputs: [decl.out("keep", OK_T, opd("r"))],
    });
    assert.equal(refusal(resolveIn(two, [two, g3, cut])), "invalid-encoding");
    // Without the truncated one the profile is judged.
    assert.equal(refusal(resolveIn(two, [two, g3])), `unsupported ${at("imports", 0)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §5: static checks precede binding and data

describe("programs §5: static order across imports", () => {
  // A child exporting its relation parameter; the root exports its own and imports A then B.
  const leaf = (name: string, o: { kind?: string; instructions?: string[]; imports?: string[] } = {}) => clean(program({
    params: [decl.param(name, o.kind ?? "relation", OK_T)], imports: o.imports ?? [], instructions: o.instructions ?? [],
    outputs: [decl.out("o", OK_T, opd(name))],
  }));
  const LEAF_IFACE = (name: string) => iface([decl.param(name, "relation", OK_T)], [], [port("o", OK_T)]);
  const rootOf = (imports: string[], o: { instructions?: string[] } = {}) => clean(program({
    params: P_PARAMS, imports, instructions: o.instructions ?? [], outputs: [decl.out("keep", OK_T, opd("r"))],
  }));
  const A = leaf("a");
  const B = leaf("b");
  const g3 = (h: string) => {
    assert.equal(h.slice(40, 42), "02");
    return h.slice(0, 40) + "03" + h.slice(42);
  };
  const noProfile = (h: string) => {
    // [domain, 2, "preview.1", ...] → [domain, 2, ...]: drop the profile item and one from the array head.
    const p = clean(tx("preview.1"));
    assert.ok(h.startsWith("88"));
    return "87" + h.slice(2).replace(p, "");
  };

  test("A missing and B of generation 3: unsupported at imports[1]", () => {
    const b3 = g3(B);
    const root = rootOf([imp("A", sha(A), LEAF_IFACE("a")), imp("B", sha(b3), LEAF_IFACE("b"))]);
    assert.equal(refusal(resolveIn(root, [root, b3])), `unsupported ${at("imports", 1)}`);
  });
  test("A imports C with no profile and B is also unsupported: unsupported at imports[0]/imports[0]", () => {
    const c = noProfile(leaf("c"));
    const a = leaf("a", { imports: [imp("C", sha(c), LEAF_IFACE("c"))] });
    const b3 = g3(B);
    const root = rootOf([imp("A", sha(a), LEAF_IFACE("a")), imp("B", sha(b3), LEAF_IFACE("b"))]);
    assert.equal(refusal(resolveIn(root, [root, a, b3, c])), `unsupported ${at("imports", 0, 0)}`);
  });
  test("two unequal bodies under A's pin, one correct: invalid-program at imports[0], in either order; B supported", () => {
    const root = rootOf([imp("A", sha(A), LEAF_IFACE("a")), imp("B", sha(B), LEAF_IFACE("b"))]);
    for (const pair of [[A, B], [B, A]]) assert.equal(refusal(resolveIn(root, [root, B], [[sha(A), pair]])), `invalid-program ${at("imports", 0)}`);
  });
  test("A missing, B supported: invalid-program at imports[0] before the absent root argument is seen", () => {
    const root = rootOf([imp("A", sha(A), LEAF_IFACE("a")), imp("B", sha(B), LEAF_IFACE("b"))]);
    assert.equal(refusal(resolveIn(root, [root, B])), `invalid-program ${at("imports", 0)}`);
  });
  test("A with the right output type and a different parameter kind: invalid-program at imports[0]", () => {
    // A value parameter of a Set type is a valid declaration; the interface differs in kind only.
    assert.equal(check(clean(program({ params: [decl.param("a", "value", OK_T)], outputs: [decl.out("o", OK_T, opd("a"))] }))), `invalid-program ${at("outputs", 0)}`);
    const a2 = clean(program({ params: [decl.param("a", "value", OK_T), decl.param("rows", "relation", OK_T)], outputs: [decl.out("o", OK_T, opd("rows"))] }));
    const expected = iface([decl.param("a", "relation", OK_T), decl.param("rows", "relation", OK_T)], [], [port("o", OK_T)]);
    const root = rootOf([imp("A", sha(a2), expected)]);
    assert.equal(refusal(resolveIn(root, [root, a2])), `invalid-program ${at("imports", 0)}`);
  });
  test("a cycle of symbolic pins closes at imports[0]/imports[0]/imports[0]; it gives no graph", () => {
    // Symbolic pins 0xaa… for A and 0xbb… for B, each body naming the other.
    const pa = "aa".repeat(32);
    const pb = "bb".repeat(32);
    const a = leaf("a", { imports: [imp("B", pb, LEAF_IFACE("b"))] });
    const b = leaf("b", { imports: [imp("A", pa, LEAF_IFACE("a"))] });
    const root = rootOf([imp("A", pa, LEAF_IFACE("a"))]);
    const pr = "cc".repeat(32);
    const items = new Map([[pr, root], [pa, a], [pb, b]]);
    const label = (bytes: Uint8Array) => unhex([...items].find(([, h]) => h === hex(bytes))![0]);
    const lookup = (pin: Uint8Array) => {
      const h = items.get(hex(pin));
      return h === undefined ? [] : [unhex(h)];
    };
    assert.deepEqual(resolveSymbolic(unhex(pr), lookup, label), { ok: false, reason: "invalid-program", site: [["imports", 0], ["imports", 0], ["imports", 0]] });
  });
  test("A and B both import C, whose first instruction is faulty: invalid-program at imports[0]/imports[0]/instructions[0]", () => {
    const c = leaf("c", { instructions: [decl.ins("bad", I_.where(opd("nothing"), OK_FIELD))] });
    const a = leaf("a", { imports: [imp("C", sha(c), LEAF_IFACE("c"))] });
    const b = leaf("b", { imports: [imp("C", sha(c), LEAF_IFACE("c"))] });
    const root = rootOf([imp("A", sha(a), LEAF_IFACE("a")), imp("B", sha(b), LEAF_IFACE("b"))]);
    assert.equal(refusal(resolveIn(root, [root, a, b, c])), `invalid-program ${path(["imports", 0], ["imports", 0], ["instructions", 0])}`);
  });
  test("root faults: an instruction naming itself, an unused read on a Text key, a repeated parameter or label", () => {
    const self = rootOf([], { instructions: [decl.ins("i", I_.where(opd("i", "rows"), OK_FIELD))] });
    assert.equal(refusal(resolveIn(self, [self])), `invalid-program ${at("instructions", 0)}`);
    const textKey = clean(program({
      params: [...P_PARAMS, decl.param("k", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "02")))))], slots: [decl.slot("s")],
      instructions: [decl.ins("i", I_.read("s", "body", opd("k")))], outputs: [decl.out("keep", OK_T, opd("r"))],
    }));
    assert.equal(refusal(resolveIn(textKey, [textKey])), `invalid-program ${at("instructions", 0)}`);
    const repeated = clean(program({ params: [...P_PARAMS, ...P_PARAMS], outputs: [decl.out("keep", OK_T, opd("r"))] }));
    assert.equal(refusal(resolveIn(repeated, [repeated])), `invalid-program ${at("parameters", 1)}`);
    const labels = clean(program({ params: P_PARAMS, outputs: [decl.out("keep", OK_T, opd("r")), decl.out("keep", OK_T, opd("r"))] }));
    assert.equal(refusal(resolveIn(labels, [labels])), `invalid-program ${at("outputs", 1)}`);
  });
  test("binding after resolution: a wrong argument type at parameters[0]; an empty or unknown selection at the root", () => {
    const g = graphOf(PARENT_P, [PROGRAM_P]);
    assert.equal(refusal(runProgram(g, [["r", value(qValue([]))]], ["keep"], null, [])), `invalid-binding ${at("parameters", 0)}`);
    for (const sel of [[], ["nope"]]) assert.equal(refusal(runProgram(g, [["r", value(standalone(OK_T, "80"))]], sel, null, [])), `invalid-binding ${ROOT}`);
  });
  test("an unsupported body held only as unrelated data: success, and that pin is never looked up", () => {
    const t = table([PARENT_P, PROGRAM_P, g3(B)]);
    assert.equal(refusal(resolveProgram(unhex(sha(PARENT_P)), t.lookup)), "ok");
    assert.deepEqual(t.log, [sha(PARENT_P), PIN_P]);
  });
  test("a wrong root: a different body under the root pin, a missing root, and unequal copies at the root", () => {
    assert.equal(refusal(resolveIn(PARENT_P, [], [[sha(PARENT_P), [PARENT_Q]]])), `invalid-program ${ROOT}`);
    assert.equal(refusal(resolveIn(PARENT_P, [])), `invalid-program ${ROOT}`);
    assert.equal(refusal(resolveIn(PARENT_P, [PROGRAM_P], [[sha(PARENT_P), [PARENT_P, PARENT_Q]]])), `invalid-program ${ROOT}`);
  });
  test("late truncation after an unsupported sibling; an unsupported descendant under a malformed import; no descent through an unsupported body", () => {
    const b3 = g3(B);
    const cut = A.slice(0, -2);
    const late = rootOf([imp("A", sha(b3), LEAF_IFACE("b")), imp("B", sha(cut), LEAF_IFACE("a"))]);
    assert.equal(refusal(resolveIn(late, [late, b3, cut])), "invalid-encoding");
    // A malformed import entry, four items with a pin second: still followed for framing and profile.
    const malformed = rootOf([ar(tx("A"), bs(sha(b3)), LEAF_IFACE("b"), "f6")]);
    assert.equal(check(malformed), `invalid-program ${at("imports", 0)}`);
    assert.equal(refusal(resolveIn(malformed, [malformed, b3])), `unsupported ${at("imports", 0)}`);
    // An unsupported body importing a truncated one: no descent, so the profile fault stands.
    const hidden = g3(leaf("a", { imports: [imp("C", sha(cut), LEAF_IFACE("a"))] }));
    const over = rootOf([imp("A", sha(hidden), LEAF_IFACE("a"))]);
    const t = table([over, hidden, cut]);
    assert.equal(refusal(resolveProgram(unhex(sha(over)), t.lookup)), `unsupported ${at("imports", 0)}`);
    assert.deepEqual(t.log, [sha(over), sha(hidden)]);
  });
  test("a shared import with a wrong second interface fails at that second edge", () => {
    const wrong = iface([decl.param("c", "relation", OK_T)], [], [port("other", OK_T)]);
    const c = leaf("c");
    const root = rootOf([imp("A", sha(c), LEAF_IFACE("c")), imp("B", sha(c), wrong)]);
    assert.equal(refusal(resolveIn(root, [root, c])), `invalid-program ${at("imports", 1)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// §9: the same policy at two call sites

// Programs §9 table: read sites, shared entries and the root result order of each selection.
const SELECTIONS: [string[], string[], number[], string[]][] = [
  [["before"], ["1/0", "1/1"], [0, 1], ["before"]],
  [["support"], ["2/0", "2/1"], [0, 1], ["support"]],
  [["after"], ["2/0", "2/1"], [0, 1], ["after"]],
  [["support", "after"], ["2/0", "2/1"], [0, 1], ["after", "support"]],
  [["support", "before"], ["1/0", "1/1", "2/0", "2/1"], [0, 1, 0, 1], ["before", "support"]],
  [["after", "before"], ["1/0", "1/1", "2/0", "2/1"], [0, 1, 0, 1], ["before", "after"]],
  [["support", "after", "before"], ["1/0", "1/1", "2/0", "2/1"], [0, 1, 0, 1], ["before", "after", "support"]],
];

describe("program bytes §9: which roster did each check use?", () => {
  const meter = new ProgramWork();
  const TW = graphOf(TWICE, [POLICY], meter);
  const checkedOccurrences = meter.expressions.checked;

  test("Twice at 01 and 02 with all three labels: equal verdicts, two w rows on different rosters, one request each", () => {
    const log: Call[] = [];
    const run = ran(runProgram(TW, twiceArgs(1, 2), ["support", "after", "before"], null, R(withdrawStore(), log), meter));
    assert.deepEqual(runResults(run).map((v) => [v.label, enc(v.value)]), [
      ["before", verdictAt(1)], ["after", verdictAt(2)], ["support", supportAt(2)],
    ]);
    // The verdicts are byte-identical; only R's body then proof question is sent, once each.
    assert.equal(verdictAt(1), verdictAt(2));
    assert.deepEqual(log, [...callsAt(Q0), ...callsAt(Q1)]);
    assert.deepEqual(sitesOf(run), ["1/0", "1/1", "2/0", "2/1"]);
    assert.deepEqual(entriesOf(run), [0, 1, 0, 1]);
    // obs constructs q once: the 76-octet q.
    const obs = runInstruction(run, 0);
    assert.ok(obs.executed);
    assert.equal(enc(obs.value), pub("q"));
    assert.equal(runPlan(run), graphProgram(TW, 0));
    assert.equal(runGraph(run), TW);
  });

  test("the work of that run, by hand (docs/alg2/3-41-calls.md, evidence 2)", () => {
    const m = new ProgramWork();
    const g = graphOf(TWICE, [POLICY], m);
    // Checked once per body: the policy's 37 (14 + 7 + 11 + 5), obs's record and param, and
    // the two value arguments param g and param next.
    assert.equal(m.expressions.checked, 41);
    assert.equal(checkedOccurrences, 41);
    assert.deepEqual([graphPrograms(g), m.bodiesChecked, m.importEdges, m.lookups, m.framedBodies], [2, 2, 1, 2, 2]);
    ran(runProgram(g, twiceArgs(1, 2), ["before", "after", "support"], null, R(withdrawStore(), []), m));
    const d = m.demands;
    const sq = d.sequence;
    assert.deepEqual([m.declaredInstances, m.instances, m.executedInstances], [3, 3, 3]);
    // Executed: two children of 37 each, obs's 2 and one per value argument.
    assert.equal(m.expressions.executed, 78);
    // obs and two calls in the root, six policy instructions per child.
    assert.deepEqual([m.executed, m.steps, m.assemblies], [15, 4, 4]);
    assert.deepEqual([sq.uses, sq.useOctets, sq.entries, sq.hits], [4, 358, 2, 2]);
    // One cumulative check per step that adds a strict answer: 1 then 2 entries.
    assert.deepEqual([sq.rowChecks, sq.rowCheckEntries], [2, 3]);
    assert.deepEqual([d.lookups, d.verifications, d.candidates, d.octets], [4, 5, 10, 2_944]);
    assert.deepEqual([m.valueArguments, m.relationArguments], [2, 2]);
  });

  test("next at 03: 62 occurrences; before alone at 01: 40; Outer checks three programs and runs four instances, 44 and 81", () => {
    const m3 = new ProgramWork();
    ran(runProgram(TW, twiceArgs(1, 3), ["before", "after", "support"], null, R(withdrawStore(), []), m3));
    // The second child keeps nothing at m: v 14 and m 7 only.
    assert.equal(m3.expressions.executed, 37 + 21 + 2 + 2);
    const m1 = new ProgramWork();
    ran(runProgram(TW, twiceArgs(1, 2), ["before"], null, R(withdrawStore(), []), m1));
    assert.deepEqual([m1.expressions.executed, m1.declaredInstances, m1.instances], [40, 3, 2]);
    const mo = new ProgramWork();
    const go = graphOf(OUTER, [TWICE, POLICY], mo);
    assert.deepEqual([graphPrograms(go), mo.expressions.checked], [3, 44]);
    const run = ran(runProgram(go, twiceArgs(1, 2), ["decision"], null, R(withdrawStore(), []), mo));
    assert.deepEqual([mo.declaredInstances, mo.instances, mo.expressions.executed], [4, 4, 81]);
    assert.equal(runInstances(run), 4);
  });

  test("trace both w rows to their argument, membership test, match, strict reads and the same entries", () => {
    const log: Call[] = [];
    const s = withdrawStore();
    const run = ran(runProgram(TW, twiceArgs(1, 2), ["before", "after", "support"], null, R(s, log)));
    // Arm every route: inspection never calls out.
    s.pins.clear();
    s.held.clear();
    s.answers.clear();
    const seq = runSequence(run);
    for (const [k, ed] of [[1, 1], [2, 2]] as const) {
      const i = runInstanceAt(run, [k]);
      assert.equal(runChild(run, 0, k), i);
      const inst = runInstance(run, i);
      assert.deepEqual([inst.parent, inst.call, inst.path, inst.sources], [0, k, [k], [["s", "lab"]]]);
      assert.equal(hex(programPin(inst.plan)), PIN_POLICY);
      // Its own argument: q from obs and its own roster.
      assert.equal(enc(inst.arguments[0]!), pub("q"));
      assert.equal(enc(inst.arguments[1]!), clean(G[ed]));
      assert.deepEqual(inst.requested, k === 1 ? ["verdicts"] : ["verdicts", "support"]);
      // The call's view: its bound arguments and selected ports.
      const c = runCall(run, 0, k);
      assert.ok(c.executed);
      assert.equal(c.child, i);
      assert.equal(c.arguments[1], inst.arguments[1]);
      assert.deepEqual(c.ports.map((p) => p.label), k === 1 ? ["verdicts"] : ["verdicts", "support"]);
      // w names this call's roster Ref; m's membership test kept the one header; v matched it to the proof.
      const w = runInstanceInstruction(run, i, 4);
      assert.ok(w.executed);
      assert.equal(enc(w.value), supportAt(ed));
      const m = runInstanceInstruction(run, i, 3);
      assert.ok(m.executed);
      assert.deepEqual(m.operation!.links(), { kind: "where", decisions: [true], kept: [0] });
      assert.equal(runInstanceOperand(run, i, 4, 0), m.value);
      const v = runInstanceInstruction(run, i, 2);
      assert.ok(v.executed);
      assert.deepEqual(v.operation!.links(), { kind: "match", mode: "present", decisions: [true], kept: [0], groups: [0] });
      for (const [r, q, entry] of [[0, Q0, 0], [1, Q1, 1]] as const) {
        const read = runInstanceInstruction(run, i, r);
        assert.ok(read.executed);
        assert.equal(runInstanceOperand(run, i, 2, r), read.value);
        assert.deepEqual(contributorsAt(read.read!, 0), [{ demand: 0, row: 0 }]);
        assert.equal(hex(encodeRequest(demandAt(inspectStrict(read.read!).demands, 0).request)), q);
        // Both directions: the step names this instance and instruction, and its use the shared entry.
        const t = read.step!;
        assert.deepEqual([runStepInstance(run, t), runStepInstruction(run, t), sequenceEntry(seq, t, 0)], [i, r, entry]);
        assert.deepEqual(sequenceStep(seq, t).names, ["R"]);
      }
    }
    // A selected port the caller never uses: the first call exports only verdicts to before.
    assert.deepEqual(runInstance(run, 0).results.map((x) => x.label), ["before", "after", "support"]);
    assert.equal(log.length, 8);
    assert.throws(() => runInstruction(run, 1), RangeError);
    assert.throws(() => runInstanceAt(run, [0]), RangeError);
    assert.throws(() => runInstance(run, 3), RangeError);
  });

  test("all seven selections at every pair of editions; the fork accepts only 03", () => {
    const fork = graphOf(TWICE_FORK, [FORK]);
    for (const [selection, sites, entries, order] of SELECTIONS) {
      for (const g of [1, 2, 3] as const) {
        for (const next of [1, 2, 3] as const) {
          for (const [plan, isFork] of [[TW, false], [fork, true]] as const) {
            const log: Call[] = [];
            const run = ran(runProgram(plan, twiceArgs(g, next), selection, null, R(withdrawStore(), log)));
            const what = `${selection} ${g} ${next} ${isFork}`;
            const expected: Record<string, string> = { before: verdictAt(g, isFork), after: verdictAt(next, isFork), support: supportAt(next, isFork) };
            assert.deepEqual(runResults(run).map((v) => [v.label, enc(v.value)]), order.map((l) => [l, expected[l]!]), what);
            assert.deepEqual(sitesOf(run), sites, what);
            assert.deepEqual(entriesOf(run), entries, what);
            assert.deepEqual(log, [...callsAt(Q0), ...callsAt(Q1)], what);
            // Even for support alone the call at 2 selects both outputs and runs d.
            const second = runInstance(run, runInstances(run) - 1);
            if (sites.includes("2/0")) assert.ok(runInstanceInstruction(run, runInstances(run) - 1, 5).executed, what);
            if (sites.includes("2/0")) assert.deepEqual(second.requested, ["verdicts", "support"], what);
          }
        }
      }
    }
  });

  test("reverse the arguments: the judgments reverse on the same two requests", () => {
    const one = ran(runProgram(TW, twiceArgs(1, 3), ["before", "after"], null, R(withdrawStore(), [])));
    const two = ran(runProgram(TW, twiceArgs(3, 1), ["before", "after"], null, R(withdrawStore(), [])));
    const vals = (r: ProgramRun) => runResults(r).map((v) => enc(v.value));
    assert.deepEqual(vals(one), [verdictAt(1), verdictAt(3)]);
    assert.deepEqual(vals(two), [verdictAt(3), verdictAt(1)]);
  });

  test("Gate and Outer: before follows g; Outer's decision follows next, its four sites prefixed by 0", () => {
    const gate1 = graphOf(GATE, [POLICY]);
    for (const ed of [1, 2, 3] as const) {
      const log: Call[] = [];
      const run = ran(runProgram(gate1, [["report", value(REPORT)], ["g", value(G[ed])]], ["before"], null, R(withdrawStore(), log)));
      assert.deepEqual(runResults(run).map((v) => [v.label, enc(v.value)]), [["before", verdictAt(ed)]]);
      assert.deepEqual(sitesOf(run), ["1/0", "1/1"]);
      assert.deepEqual(log, [...callsAt(Q0), ...callsAt(Q1)]);
    }
    const gf = graphOf(GATE_FORK, [FORK]);
    assert.deepEqual(out(runProgram(gf, [["report", value(REPORT)], ["g", value(G[3])]], ["before"], null, R(withdrawStore(), []))), [["before", verdictAt(3, true)]]);
    const go = graphOf(OUTER, [TWICE, POLICY]);
    const run = ran(runProgram(go, twiceArgs(1, 3), ["decision"], null, R(withdrawStore(), [])));
    assert.deepEqual(runResults(run).map((v) => [v.label, enc(v.value)]), [["decision", verdictAt(3)]]);
    assert.deepEqual(sitesOf(run), ["0/1/0", "0/1/1", "0/2/0", "0/2/1"]);
    // The call at 0/2 still returns support to Twice; Outer selected before and after.
    const t = runChild(run, 0, 0);
    assert.deepEqual(runInstance(run, t).requested, ["before", "after"]);
    const c = runCall(run, t, 2);
    assert.ok(c.executed);
    assert.deepEqual(c.ports.map((p) => [p.label, enc(p.value)]), [["verdicts", verdictAt(3)], ["support", supportAt(3)]]);
    assert.equal(runInstanceAt(run, [0, 2]), c.child);
    // Outer cannot name that port on run.
    const supportOut = clean(outer(sha(TWICE))).replace(clean(decl.out("decision", V_T, opd("run", "after"))), clean(decl.out("decision", W_T, opd("run", "support"))));
    assert.equal(check(supportOut), `invalid-program ${at("outputs", 0)}`);
    const fo = graphOf(OUTER_FORK, [TWICE_FORK, FORK]);
    assert.deepEqual(out(runProgram(fo, twiceArgs(1, 3), ["decision"], null, R(withdrawStore(), []))), [["decision", verdictAt(3, true)]]);
  });
});

describe("program bytes §9: which path failed?", () => {
  const TW = graphOf(TWICE, [POLICY]);
  const GA = graphOf(GATE, [POLICY]);
  const OU = graphOf(OUTER, [TWICE, POLICY]);
  const gateArgs = (): [string, Value][] => [["report", value(REPORT)], ["g", value(G[1])]];

  test("withhold the proof: Gate at 1/1, Twice at the first proof site of its selection, Outer at 0/1/1; the body stops one earlier", () => {
    for (const [withhold, r, calls] of [["proof", 1, [...callsAt(Q0), ...callsAt(Q1)]], ["body", 0, callsAt(Q0)]] as const) {
      const log: Call[] = [];
      assert.equal(refusal(runProgram(GA, gateArgs(), ["before"], null, R(withdrawStore({ withhold }), log))), `incomplete ${ins(1, r)}`);
      assert.deepEqual(log, calls);
      for (const [selection, sites] of SELECTIONS) {
        const l: Call[] = [];
        const first = sites[r]!.split("/").map(Number);
        assert.equal(refusal(runProgram(TW, twiceArgs(1, 2), selection, null, R(withdrawStore({ withhold }), l))), `incomplete ${ins(...first)}`, `${selection}`);
        assert.deepEqual(l, calls);
      }
      const lo: Call[] = [];
      assert.equal(refusal(runProgram(OU, twiceArgs(1, 2), ["decision"], null, R(withdrawStore({ withhold }), lo))), `incomplete ${ins(0, 1, r)}`);
      assert.deepEqual(lo, calls);
    }
  });

  test("Outer and Twice without the policy, or with only its fork at the policy pin: invalid-program at imports[0]/imports[0]", () => {
    assert.equal(refusal(resolveIn(OUTER, [OUTER, TWICE])), `invalid-program ${at("imports", 0, 0)}`);
    assert.equal(refusal(resolveIn(OUTER, [OUTER, TWICE], [[PIN_POLICY, [FORK]]])), `invalid-program ${at("imports", 0, 0)}`);
    // A matching policy whose v names an unknown operand: that import path, then instructions[2].
    const bad = POLICY.replace(clean(opd("p", "rows")), clean(opd("u", "rows")));
    assert.equal(bad.length, POLICY.length);
    const tw = clean(twice(sha(bad)));
    const ou = clean(outer(sha(tw)));
    assert.equal(refusal(resolveIn(ou, [ou, tw, bad])), `invalid-program ${path(["imports", 0], ["imports", 0], ["instructions", 2])}`);
    // Selection cannot hide a static fault: no run is possible without a graph, and no data route is asked.
  });

  test("Gate exporting support from check: invalid-program at outputs[0]; Twice without next: invalid-binding at parameters[2]", () => {
    const exported = clean(gate(PIN_POLICY, [decl.out("before", W_T, opd("check", "support"))]));
    assert.equal(check(exported), `invalid-program ${at("outputs", 0)}`);
    assert.equal(refusal(resolveIn(exported, [exported, POLICY])), `invalid-program ${at("outputs", 0)}`);
    const log: Call[] = [];
    assert.equal(refusal(runProgram(TW, twiceArgs(1, 2).slice(0, 2), ["before"], null, R(store(), log, true))), `invalid-binding ${at("parameters", 2)}`);
    assert.deepEqual(log, []);
  });

  test("Outer selecting after alone: the proof refusal moves to 0/2/1; with only Twice's fork at its pin, imports[0] before any request", () => {
    const changed = clean(outer(sha(TWICE), ["after"]));
    const g = graphOf(changed, [TWICE, POLICY]);
    const log: Call[] = [];
    assert.equal(refusal(runProgram(g, twiceArgs(1, 2), ["decision"], null, R(withdrawStore({ withhold: "proof" }), log))), `incomplete ${ins(0, 2, 1)}`);
    assert.deepEqual(log, [...callsAt(Q0), ...callsAt(Q1)]);
    assert.equal(refusal(resolveIn(changed, [changed, POLICY, FORK], [[sha(TWICE), [TWICE_FORK]]])), `invalid-program ${at("imports", 0)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// §9: a contradiction across a call, and two calls to Body

describe("program bytes §9: a contradiction across a call", () => {
  /** A fresh R committing to an empty body answer for O1 and a proof answer carrying O1. */
  const contradictory = () => {
    const s = store();
    offer(s, Q0, EMPTY_H, []);
    offer(s, Q1, P_O1, [O1]);
    return s;
  };
  const READ_BODY = decl.ins("hb", I_.read("s", "body", opd("q")));
  const READ_PROOF = decl.ins("hp", I_.read("s", "proof", opd("q")));
  const CALL = (name: string, imported: string) => decl.ins(name, call(imported, [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"]));
  const parentWith = (first: [string, string, string], second: [string, string, string]) => clean(program({
    params: [Q_PARAM], slots: [decl.slot("s")],
    imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE), imp("Proof", sha(PROOF_PROGRAM), PROOF_IFACE)],
    instructions: [first[0], second[0]],
    outputs: [decl.out("zero", first[2], opd(first[1], first[1] === "hb" || first[1] === "hp" ? "rows" : "result")),
      decl.out("one", second[2], opd(second[1], second[1] === "hb" || second[1] === "hp" ? "rows" : "result"))],
  }));
  const rows: [string, [string, string, string], [string, string, string], string][] = [
    ["read body, call Proof", [READ_BODY, "hb", H_T], [CALL("cp", "Proof"), "cp", PROOF_SET_T], ins(1, 0)],
    ["call Body, read proof", [CALL("cb", "Body"), "cb", H_T], [READ_PROOF, "hp", PROOF_SET_T], ins(1)],
    ["call Body, call Proof", [CALL("cb", "Body"), "cb", H_T], [CALL("cp", "Proof"), "cp", PROOF_SET_T], ins(1, 0)],
    ["call Proof, call Body", [CALL("cp", "Proof"), "cp", PROOF_SET_T], [CALL("cb", "Body"), "cb", H_T], ins(1, 0)],
  ];
  const ITEMS = [BODY_PROGRAM, PROOF_PROGRAM];

  test("each child alone succeeds; Body records a miss", () => {
    const body = ran(runProgram(graphOf(BODY_PROGRAM, []), [["q", value(qValue([o1]))]], ["result"], null, R(contradictory(), [])));
    assert.deepEqual(runResults(body).map((v) => enc(v.value)), [EMPTY_H]);
    const h = runInstruction(body, 0);
    assert.ok(h.executed);
    assert.deepEqual(strictMisses(h.read!), [0]);
    const proof = ran(runProgram(graphOf(PROOF_PROGRAM, []), [["q", value(qValue([o1]))]], ["result"], null, R(contradictory(), [])));
    assert.deepEqual(runResults(proof).map((v) => enc(v.value)), [P_O1]);
  });
  for (const [name, first, second, site] of rows) {
    test(`${name}: incomplete at ${site} in either root order; the second output alone succeeds`, () => {
      const parent = parentWith(first, second);
      const g = graphOf(parent, ITEMS);
      for (const sel of [["zero", "one"], ["one", "zero"]]) {
        assert.equal(refusal(runProgram(g, [["q", value(qValue([o1]))]], sel, null, R(contradictory(), []))), `incomplete ${site}`, `${sel}`);
      }
      const log: Call[] = [];
      const run = ran(runProgram(g, [["q", value(qValue([o1]))]], ["one"], null, R(contradictory(), log)));
      assert.equal(runInstances(run), second[1].startsWith("c") ? 2 : 1);
      assert.equal(log.filter((c) => c.kind === "answer").length, 1);
    });
  }
});

describe("program bytes §9: two calls to Body", () => {
  const REV: typeof R_COORDS = { source: "52", revision: "09", boundary: "01" };
  const QO = clean(bodyQ("52", "09", o1));
  const QE = clean(bodyQ("52", "09", e));
  const fresh = () => {
    const s = store();
    offer(s, QO, H_O1, [O1]);
    offer(s, QE, EMPTY_H, []);
    return s;
  };
  const PARENT = clean(program({
    params: [decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)], slots: [decl.slot("lab")],
    imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE)],
    instructions: [
      decl.ins("one", call("Body", [arg("q", "relation", opd("first"))], [src("s", "lab")], ["result"])),
      decl.ins("two", call("Body", [arg("q", "relation", opd("second"))], [src("s", "lab")], ["result"])),
    ],
    outputs: [decl.out("a", H_T, opd("one", "result")), decl.out("b", H_T, opd("two", "result"))],
  }));
  const g = graphOf(PARENT, [BODY_PROGRAM]);

  test("two distinct questions, each instance's own argument and key, a hit then a completed miss; swapped on the same plan", () => {
    for (const swap of [false, true]) {
      const [first, second] = swap ? [e, o1] : [o1, e];
      const log: Call[] = [];
      const run = ran(runProgram(g, [["first", value(qValue([first]))], ["second", value(qValue([second]))]], ["b", "a"], null, [column("R", REV, fresh(), log)]));
      const [hit, miss] = swap ? [EMPTY_H, H_O1] : [H_O1, EMPTY_H];
      assert.deepEqual(runResults(run).map((v) => [v.label, enc(v.value)]), [["a", hit], ["b", miss]]);
      assert.deepEqual(log.filter((c) => c.kind === "answer").map((c) => c.arg), swap ? [QE, QO] : [QO, QE]);
      assert.deepEqual(sitesOf(run), ["0/0", "1/0"]);
      assert.deepEqual(entriesOf(run), [0, 1]);
      for (const [k, key] of [[0, first], [1, second]] as const) {
        const i = runChild(run, 0, k);
        assert.equal(enc(runInstance(run, i).arguments[0]!), clean(qValue([key])));
        const h = runInstanceInstruction(run, i, 0);
        assert.ok(h.executed);
        // Local demand 0 of this instance's read asks its own key.
        assert.equal(hex(encodeRequest(demandAt(inspectStrict(h.read!).demands, 0).request)), key === o1 ? QO : QE);
        assert.deepEqual(strictMisses(h.read!), key === e ? [0] : []);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §§2, 3 and 6: Inspect, Echo and shared calls

const C1: Cat = { source: "43", revision: "01" };
/** A catalog column: body(x) is x's header, pointers(x) as given, each under its own qualification. */
function catalog(name: string, c: Cat, log: Call[], o: { body?: "supply" | "withhold" | "miss"; pointers?: "withhold" | "supply"; qual?: string; pointerQual?: string } = {}) {
  const s = store();
  const bq = catQ(c, "body", x);
  if (o.body === "miss") listed(s, bq, EMPTY_H, EMPTY_H, [], o.qual);
  else listed(s, bq, X_HEADERS, o.body === "withhold" ? null : X_HEADERS, o.body === "withhold" ? [] : [XB], o.qual);
  if (o.pointers !== undefined) {
    const pq = catQ(c, "pointers", x);
    listed(s, pq, X_POINTERS, o.pointers === "withhold" ? null : X_POINTERS, o.pointers === "withhold" ? [] : [XB], o.pointerQual ?? o.qual);
  }
  return column(name, { source: c.source, revision: c.revision, boundary: "01" }, s, log);
}
const KX = () => value(qValue([x]));
const answered = (log: Call[]) => log.filter((c) => c.kind === "answer").map((c) => c.arg);
const P_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
const PTR_CHILD = clean(program({
  params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
  instructions: [decl.ins("p", I_.read("catalog", "pointers", opd("keys")))],
  outputs: [decl.out("result", P_T, opd("p", "rows"))],
}));
const PTR_IFACE = iface([decl.param("keys", "relation", I_T)], [decl.slot("catalog")], [port("result", P_T)]);

describe("programs §2: a parent selecting in the call", () => {
  const parent = (selected: string[], exported = "present") => clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], selected))],
    outputs: [decl.out("queue", I_T, opd("c", exported))],
  }));
  test("present in the call succeeds with the missing marker; both refuse at 0/2; marked alone while exporting present is invalid", () => {
    const log: Call[] = [];
    const g = graphOf(parent(["present"]), [INSPECT]);
    assert.deepEqual(out(runProgram(g, [["keys", KX()]], ["queue"], null, [catalog("C", C1, log, { pointers: "withhold" })])), [["queue", clean(qValue([x]))]]);
    assert.deepEqual(answered(log), [catQ(C1, "body", x)]);
    const both = graphOf(parent(["present", "marked"]), [INSPECT]);
    const l2: Call[] = [];
    assert.equal(refusal(runProgram(both, [["keys", KX()]], ["queue"], null, [catalog("C", C1, l2, { pointers: "withhold" })])), `incomplete ${ins(0, 2)}`);
    assert.deepEqual(answered(l2), [catQ(C1, "body", x), catQ(C1, "pointers", x)]);
    assert.equal(check(parent(["marked"])), `invalid-program ${at("outputs", 0)}`);
    // Supplied pointers: both selected and the parent still exports present only.
    assert.deepEqual(out(runProgram(both, [["keys", KX()]], ["queue"], null, [catalog("C", C1, [], { pointers: "supply" })])), [["queue", clean(qValue([x]))]]);
  });
  test("an inventory qualification that changes across a call refuses at the child's read, in either order", () => {
    const split = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
      imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
      instructions: [
        decl.ins("body", I_.read("evidence", "body", opd("keys"))),
        decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
        decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "evidence")], ["result"])),
      ],
      outputs: [decl.out("o", P_T, opd("c", "result"))],
    }));
    const g = graphOf(split, [PTR_CHILD]);
    for (const [first, second] of [["01", "02"], ["02", "01"]] as const) {
      assert.equal(refusal(runProgram(g, [["keys", KX()]], ["o"], null, [catalog("C", C1, [], { pointers: "supply", qual: first, pointerQual: second })])), `incomplete ${ins(2, 0)}`);
    }
    assert.deepEqual(out(runProgram(g, [["keys", KX()]], ["o"], null, [catalog("C", C1, [], { pointers: "supply", qual: "02", pointerQual: "02" })])), [["o", X_POINTERS]]);
  });
});

describe("programs §3: the cost of supplying an argument", () => {
  const parent = (second = true) => clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
    imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
    instructions: [
      decl.ins("body", I_.read("catalog", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
      decl.ins("c", call("echo", [arg("first", "relation", opd("keys")), ...(second ? [arg("second", "relation", opd("seen", "rows"))] : [])], [], ["kept"])),
    ],
    outputs: [decl.out("original", I_T, opd("keys")), decl.out("repeated", I_T, opd("c", "kept"))],
  }));
  const g = graphOf(parent(), [ECHO]);
  test("original alone asks nothing; repeated demands the unused second argument's read; a complete miss gives {(x)}", () => {
    const log: Call[] = [];
    assert.deepEqual(out(runProgram(g, [["keys", KX()]], ["original"], null, [catalog("C", C1, log, { body: "withhold" })])), [["original", clean(qValue([x]))]]);
    assert.deepEqual(log, []);
    assert.equal(refusal(runProgram(g, [["keys", KX()]], ["repeated"], null, [catalog("C", C1, [], { body: "withhold" })])), `incomplete ${ins(0)}`);
    const run = ran(runProgram(g, [["keys", KX()]], ["repeated"], null, [catalog("C", C1, [], { body: "miss" })]));
    assert.deepEqual(runResults(run).map((v) => enc(v.value)), [clean(qValue([x]))]);
    // The caller supplied an empty second argument; the run retains the miss behind it.
    const c = runCall(run, 0, 2);
    assert.ok(c.executed);
    assert.deepEqual(c.arguments.map(enc), [clean(qValue([x])), clean(qValue([]))]);
    const body = runInstruction(run, 0);
    assert.ok(body.executed);
    assert.deepEqual(strictMisses(body.read!), [0]);
    // A child with no slot and no instructions: the instance has no sources and its port is its argument.
    const echo = runInstance(run, c.child);
    assert.deepEqual([echo.sources, echo.requested], [[], ["kept"]]);
  });
  test("omitting the second assignment fails at instructions[2], even for original alone", () => {
    assert.equal(check(parent(false)), `invalid-program ${at("instructions", 2)}`);
  });
});

describe("programs §6: one program at two call sites", () => {
  const parent = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [
      decl.ins("c0", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present"])),
      decl.ins("c1", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["marked"])),
    ],
    outputs: [decl.out("p", I_T, opd("c0", "present")), decl.out("m", I_T, opd("c1", "marked"))],
  }));
  const g = graphOf(parent, [INSPECT]);
  test("both outputs: incomplete at 1/2; the first alone gives {(x)}; a result at one site never covers the other", () => {
    const log: Call[] = [];
    assert.equal(refusal(runProgram(g, [["keys", KX()]], ["m", "p"], null, [catalog("C", C1, log, { pointers: "withhold" })])), `incomplete ${ins(1, 2)}`);
    // The body question is asked once and reused at the second site.
    assert.deepEqual(answered(log), [catQ(C1, "body", x), catQ(C1, "pointers", x)]);
    assert.deepEqual(out(runProgram(g, [["keys", KX()]], ["p"], null, [catalog("C", C1, [], { pointers: "withhold" })])), [["p", clean(qValue([x]))]]);
  });
});

// ---------------------------------------------------------------------------------------------
// The 3.40 conflict across a call, a local stop, computed keys from a call and two ports of one call

describe("one comparison through calls", () => {
  const V_ = X.field(X.row, "value");
  const sym = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("s")],
    imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("skip", I_.where(opd("body", "rows"), X.literal("00", "f5"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "s")], ["result"])),
    ],
    outputs: [decl.out("out", P_T, opd("c", "result"))],
  }));
  test("an identity conflict between an earlier answer and a candidate on a failed answer inside a call: 3/0, both column orders; real addresses give incomplete", () => {
    const B = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
    const L: Cat = { source: "4c", revision: "01" };
    const MIRROR: Cat = { source: "4d", revision: "09" };
    const slot = (log: Call[]) => {
      const sl = store();
      const sm = store();
      listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
      listed(sm, catQ(MIRROR, "body", x), X_HEADERS, X_HEADERS, [XB]);
      listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [B]);
      listed(sm, catQ(MIRROR, "pointers", x), X_POINTERS, X_POINTERS, [XB]);
      return { L: column("L", { ...L, boundary: "01" }, sl, log), MIRROR: column("Mirror", { ...MIRROR, boundary: "01" }, sm, log) };
    };
    const identify = (ref: Uint8Array) => (hex(ref) === sha(B) ? unhex(x) : ref);
    const g = graphOf(sym, [PTR_CHILD]);
    for (const order of [["L", "MIRROR"], ["MIRROR", "L"]] as const) {
      const log: Call[] = [];
      const cols = slot(log);
      assert.equal(refusal(runSymbolic(g, [["keys", KX()]], ["out"], null, order.map((n) => cols[n]), identify)), `identity-conflict ${ins(3, 0)}`, order.join());
      assert.equal(log.filter((c) => c.kind === "answer").length, 4);
      const real = slot([]);
      assert.equal(refusal(runProgram(g, [["keys", KX()]], ["out"], null, order.map((n) => real[n]))), `incomplete ${ins(3, 0)}`);
    }
    assert.deepEqual(runSymbolic(g, [["keys", KX()]], ["out"], null, [slot([]).MIRROR], identify), { ok: true });
  });

  test("a local stop in a child before a later read: no callback; skip that instruction and the read runs", () => {
    const stop = clean(program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: [
        decl.ins("p", I_.project(opd("q"), X.record(["ref", X.field(X.row, "ref")]))),
        decl.ins("h", I_.read("s", "body", opd("q"))),
      ],
      outputs: [decl.out("a", I_T, opd("p", "rows")), decl.out("b", H_T, opd("h", "rows"))],
    }));
    const stopIface = iface([decl.param("q", "relation", I_T)], [decl.slot("s")], [port("a", I_T), port("b", H_T)]);
    const caller = (selected: string[]) => clean(program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      imports: [imp("stop", sha(stop), stopIface)],
      instructions: [decl.ins("c", call("stop", [arg("q", "relation", opd("q"))], [src("s", "s")], selected))],
      outputs: [decl.out("o", H_T, opd("c", "b"))],
    }));
    // The projection runs three occurrences per row: record, field and row.
    const limits = lowered({ ...PROGRAM_LIMITS, occurrences: 2 });
    const log: Call[] = [];
    assert.throws(() => runProgramWith(graphOf(caller(["a", "b"]), [stop]), [["q", value(qValue([o1]))]], ["o"], null, R(withdrawStore(), log), new ProgramWork(), limits), ExecutionLimit);
    assert.deepEqual(log, []);
    const l2: Call[] = [];
    const run = runProgramWith(graphOf(caller(["b"]), [stop]), [["q", value(qValue([o1]))]], ["o"], null, R(withdrawStore(), l2), new ProgramWork(), limits);
    assert.deepEqual(out(run), [["o", H_O1]]);
    assert.deepEqual(l2, callsAt(Q0));
    // A deferred form in a child is a static stop: the resolution throws before any data route.
    // Slice 3.59 checks union now, so the pending walk took its place; slice 3.61
    // (docs/alg2/3-61-reach.md) checks walk, so the pending probe kept the stop; slice 3.64
    // (docs/alg2/3-64-ready.md) checks probe, so a batch slot of the child kept it; slice 3.65
    // (docs/alg2/3-65-census.md) checks batch slots and imports, so no program form is deferred and
    // that child now resolves. The union child resolves, and the malformed probe that used to stop
    // is now a fault at the child's instruction.
    const childWith = (op: string, slots: readonly string[] = []) =>
      clean(program({ params: [decl.param("q", "relation", I_T)], slots, instructions: [decl.ins("u", op)], outputs: [decl.out("a", I_T, opd("q"))] }));
    const via = (child: string, slots: readonly string[] = []) => clean(program({
      params: [decl.param("q", "relation", I_T)], imports: [imp("d", sha(child), iface([decl.param("q", "relation", I_T)], slots, [port("a", I_T)]))],
      outputs: [decl.out("o", I_T, opd("q"))],
    }));
    const batch = [decl.slot("b", "batch")];
    const deferred = childWith(ar(tx("union"), opd("q"), opd("q")), batch);
    assert.equal(resolveIn(via(deferred, batch), [via(deferred, batch), deferred]).ok, true);
    const malformed = childWith(ar(tx("probe"), opd("q"), opd("q")));
    const faulted = resolveIn(via(malformed), [via(malformed), malformed]);
    assert.deepEqual(faulted.ok ? null : [faulted.reason, "site" in faulted ? faulted.site : null], ["invalid-program", [["imports", 0], ["instructions", 0]]]);
    const unioned = childWith(ar(tx("union"), opd("q"), opd("q")));
    assert.equal(resolveIn(via(unioned), [via(unioned), unioned]).ok, true);
  });

  test("two ports of one call as both operands of a match: never conflated with a self match", () => {
    const split = clean(program({
      params: [decl.param("r", "relation", OK_T)],
      instructions: [decl.ins("t", I_.where(opd("r"), OK_FIELD)), decl.ins("f", I_.where(opd("r"), X.not(OK_FIELD)))],
      outputs: [decl.out("t", OK_T, opd("t", "rows")), decl.out("f", OK_T, opd("f", "rows"))],
    }));
    const splitIface = iface(P_PARAMS, [], [port("t", OK_T), port("f", OK_T)]);
    const caller = clean(program({
      params: P_PARAMS, imports: [imp("split", sha(split), splitIface)],
      instructions: [
        decl.ins("c", call("split", [arg("r", "relation", opd("r"))], [], ["t", "f"])),
        decl.ins("m", I_.match(opd("c", "t"), opd("c", "f"), X.literal("00", "f5"), X.literal("00", "f5"), "present")),
      ],
      outputs: [decl.out("o", OK_T, opd("m", "rows"))],
    }));
    const g = graphOf(caller, [split]);
    const T = clean(standalone(OK_T, ar(ar("f5"))));
    const EMPTY = clean(standalone(OK_T, "80"));
    // Only true rows: t = {true}, f empty, so nothing on the left finds a partner.
    const one = ran(runProgram(g, [["r", value(T)]], ["o"], null, []));
    assert.deepEqual(runResults(one).map((v) => enc(v.value)), [EMPTY]);
    assert.deepEqual([enc(runInstanceOperand(one, 0, 1, 0)), enc(runInstanceOperand(one, 0, 1, 1))], [T, EMPTY]);
    const both = standalone(OK_T, ar(ar("f4"), ar("f5")));
    assert.deepEqual(out(runProgram(g, [["r", value(both)]], ["o"], null, [])), [["o", T]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Static faults of arguments, mappings and selections (09 §3, 11 §3)

describe("call faults, each at the call", () => {
  const CHILD_PARAMS = [decl.param("rows", "relation", OK_T), decl.param("flag", "value", "00")];
  const CI = iface(CHILD_PARAMS, [decl.slot("cat")], [port("y", OK_T), port("b", OK_T)]);
  const GOOD_ARGS = [arg("rows", "relation", opd("r")), arg("flag", "value", X.param("f"))];
  const caller = (o: { args?: string[]; sources?: string[]; selected?: string[]; op?: string; outputs?: string[]; later?: boolean; imports?: string[] } = {}) => clean(program({
    params: [...P_PARAMS, decl.param("f", "value", "00"), decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
    imports: o.imports ?? [imp("C", "22".repeat(32), CI)],
    instructions: [
      decl.ins("k", o.op ?? call("C", o.args ?? GOOD_ARGS, o.sources ?? [src("cat", "s")], o.selected ?? ["y", "b"])),
      ...(o.later ? [decl.ins("later", I_.where(opd("r"), OK_FIELD))] : []),
    ],
    outputs: o.outputs ?? [decl.out("o", OK_T, opd("k", "y"))],
  }));
  const fault = `invalid-program ${at("instructions", 0)}`;

  test("the well-formed call checks; its fields", () => {
    assert.equal(check(caller()), "ok");
    const plan = checkProgram(unhex(caller()));
    assert.ok(plan.ok);
    const c = programInstruction(plan.plan, 0);
    assert.deepEqual(c.call!.sources, [["cat", "s"]]);
    assert.deepEqual(c.call!.labels, ["y", "b"]);
    assert.deepEqual(c.parameters, [1]);
    assert.deepEqual(c.call!.arguments[1]!.expression!.path, [2, 1, 2]);
    assert.equal(hex(programBytes(plan.plan).subarray(c.expressions[0]!.start, c.expressions[0]!.end)), clean(X.param("f")));
    assert.equal(c.checked, 1);
  });
  const CASES: [string, Parameters<typeof caller>[0]][] = [
    ["a missing argument", { args: [GOOD_ARGS[0]!] }],
    ["an extra argument", { args: [...GOOD_ARGS, arg("x", "value", X.param("f"))] }],
    ["a wrong name", { args: [GOOD_ARGS[0]!, arg("flags", "value", X.param("f"))] }],
    ["a wrong kind", { args: [arg("rows", "value", opd("r")), GOOD_ARGS[1]!] }],
    ["a relation of another type", { args: [arg("rows", "relation", opd("q")), GOOD_ARGS[1]!] }],
    ["a value parameter as a relation", { args: [arg("rows", "relation", opd("f")), GOOD_ARGS[1]!] }],
    ["a forward relation", { args: [arg("rows", "relation", opd("later", "rows")), GOOD_ARGS[1]!], later: true }],
    ["a value of another type", { args: [GOOD_ARGS[0]!, arg("flag", "value", X.literal("01", ar("01", "01")))] }],
    ["a relation parameter as a value", { args: [GOOD_ARGS[0]!, arg("flag", "value", X.param("r"))] }],
    ["a current row in a value", { args: [GOOD_ARGS[0]!, arg("flag", "value", X.field(X.row, "ok"))] }],
    ["no sources", { sources: [] }],
    ["an extra source", { sources: [src("cat", "s"), src("cat", "s")] }],
    ["a wrong child slot", { sources: [src("catalog", "s")] }],
    ["a caller name that is no slot", { sources: [src("cat", "r")] }],
    ["an empty selection", { selected: [] }],
    ["an unknown label", { selected: ["z"] }],
    ["a repeated label", { selected: ["y", "y"] }],
    ["reversed labels", { selected: ["b", "y"] }],
    ["an unknown import", { op: call("D", GOOD_ARGS, [src("cat", "s")], ["y"]) }],
    ["a parameter named as the import", { op: call("r", GOOD_ARGS, [src("cat", "s")], ["y"]) }],
    ["a short call", { op: ar(tx("call"), tx("C"), ar(...GOOD_ARGS), ar(src("cat", "s"))) }],
    ["a binder shadowing the slot", { args: [GOOD_ARGS[0]!, arg("flag", "value", X.kase(X.none("00"), X.literal("00", "f5"), "s", X.local("s")))] }],
    ["a binder shadowing the import", { args: [GOOD_ARGS[0]!, arg("flag", "value", X.kase(X.none("00"), X.literal("00", "f5"), "C", X.local("C")))] }],
    ["a binder shadowing the call itself", { args: [GOOD_ARGS[0]!, arg("flag", "value", X.kase(X.none("00"), X.literal("00", "f5"), "k", X.local("k")))] }],
  ];
  for (const [name, o] of CASES) test(`${name}`, () => assert.equal(check(caller(o)), fault));

  test("an unselected port is no result: invalid at the output", () => {
    assert.equal(check(caller({ selected: ["y"], outputs: [decl.out("o", OK_T, opd("k", "b"))] })), `invalid-program ${at("outputs", 0)}`);
    assert.equal(check(caller({ outputs: [decl.out("o", OK_T, opd("k", "rows"))] })), `invalid-program ${at("outputs", 0)}`);
  });
  test("a complex value with a literal and an option binder; a child's names never bind in the caller and the reverse", () => {
    // Binder h is in no local namespace of the caller; the child's own parameter name rows is not either.
    const complex = X.kase(X.none("00"), X.literal("00", "f5"), "h", X.bin("and", X.local("h"), X.param("f")));
    assert.equal(check(caller({ args: [GOOD_ARGS[0]!, arg("flag", "value", complex)] })), "ok");
    assert.equal(check(caller({ args: [GOOD_ARGS[0]!, arg("flag", "value", X.kase(X.none("00"), X.literal("00", "f5"), "rows", X.local("rows")))] })), "ok");
    // A value naming the child's parameter is not the caller's.
    assert.equal(check(caller({ args: [GOOD_ARGS[0]!, arg("flag", "value", X.param("flag"))] })), fault);
    // Capture: a child expression naming the caller's f is invalid inside the child.
    const child = clean(program({
      params: CHILD_PARAMS, slots: [decl.slot("cat")],
      instructions: [decl.ins("w", I_.where(opd("rows"), X.param("f")))],
      outputs: [decl.out("y", OK_T, opd("w", "rows")), decl.out("b", OK_T, opd("rows"))],
    }));
    const root = caller({ imports: [imp("C", sha(child), CI)] });
    assert.equal(refusal(resolveIn(root, [root, child])), `invalid-program ${path(["imports", 0], ["instructions", 0])}`);
    // A child reusing the caller's names (r, s, k) for its own declarations is fine.
    const reuse = clean(program({
      params: CHILD_PARAMS, slots: [decl.slot("cat")],
      instructions: [decl.ins("k", I_.where(opd("rows"), X.param("flag"))), decl.ins("s", I_.where(opd("rows"), X.literal("00", "f5")))],
      outputs: [decl.out("y", OK_T, opd("k", "rows")), decl.out("b", OK_T, opd("s", "rows"))],
    }));
    const r2 = caller({ imports: [imp("C", sha(reuse), CI)] });
    assert.equal(refusal(resolveIn(r2, [r2, reuse])), "ok");
  });
  // Superseded by slice 3.65 (docs/alg2/3-65-census.md): an import with a batch slot checks; with no
  // call it maps nothing, so only the resolution's comparison can fail.
  test("an import with a batch slot checks (3.65); in a resolution the missing child fails the comparison", () => {
    const two = iface(CHILD_PARAMS, [decl.slot("cat"), decl.slot("dog")], [port("y", OK_T)]);
    const batch = iface(CHILD_PARAMS, [decl.slot("cat", "batch")], [port("y", OK_T)]);
    // Obsolete deferral (3.42): an import with two indexed slots checks.
    const withTwo = clean(program({ params: P_PARAMS, imports: [imp("C", "22".repeat(32), two)], outputs: [decl.out("o", OK_T, opd("r"))] }));
    assert.equal(check(withTwo), "ok");
    assert.equal(refusal(resolveIn(withTwo, [withTwo])), `invalid-program ${at("imports", 0)}`);
    for (const i of [batch]) {
      const root = clean(program({ params: P_PARAMS, imports: [imp("C", "22".repeat(32), i)], outputs: [decl.out("o", OK_T, opd("r"))] }));
      assert.equal(check(root), "ok");
      // Missing child: the comparison fails first.
      assert.equal(refusal(resolveIn(root, [root])), `invalid-program ${at("imports", 0)}`);
    }
    // A malformed interface is a fault, never a stop.
    const bad = iface(CHILD_PARAMS, [decl.slot("cat", "BATCH")], [port("y", OK_T)]);
    assert.equal(check(clean(program({ params: P_PARAMS, imports: [imp("C", "22".repeat(32), bad)], outputs: [decl.out("o", OK_T, opd("r"))] }))), `invalid-program ${at("imports", 0)}`);
  });
});

// ---------------------------------------------------------------------------------------------
// Host inputs: hostile views, lengths and getters, altered pins and replies, nesting

describe("a hostile table and reuse", () => {
  const ITEMS = [OUTER, TWICE, POLICY];
  test("malformed answers throw TypeError; host exceptions propagate unchanged", () => {
    const pin = unhex(sha(OUTER));
    assert.throws(() => resolveProgram(pin, (() => null) as never), TypeError);
    assert.throws(() => resolveProgram(pin, (() => ["00"]) as never), TypeError);
    assert.throws(() => resolveProgram(pin, (() => [, unhex(OUTER)]) as never), TypeError);
    assert.throws(() => resolveProgram(pin.subarray(1), table(ITEMS).lookup), TypeError);
    assert.throws(() => resolveProgram(pin, "table" as never), TypeError);
    const boom = new Error("host");
    assert.throws(() => resolveProgram(pin, () => { throw boom; }), (e) => e === boom);
    const getter: Uint8Array[] = [];
    Object.defineProperty(getter, 0, { get() { throw boom; }, enumerable: true });
    Object.defineProperty(getter, "length", { value: 1 });
    assert.throws(() => resolveProgram(pin, () => getter), (e) => e === boom);
    assert.throws(() => runProgram({} as never, [], ["x"], null, []), TypeError);
    // A forged graph or run handle is no handle.
    const g = graphOf(PARENT_P, [PROGRAM_P]);
    assert.throws(() => runProgram(Object.create(Object.getPrototypeOf(g)), [], ["keep"], null, []), TypeError);
    assert.throws(() => graphPrograms({} as never), TypeError);
    assert.throws(() => runInstances({} as never), TypeError);
  });
  test("intrinsic lengths; an altered pin argument, root pin and earlier replies change nothing; each pin once", () => {
    const t = table(ITEMS);
    const root = unhex(sha(OUTER));
    const replies: Uint8Array[] = [];
    const lookup = (pin: Uint8Array) => {
      const answer = t.lookup.call(undefined, pin).map((b) => {
        const v = b.slice();
        Object.defineProperty(v, "length", { value: 3 });
        return v;
      });
      // Corrupt the argument, the caller's root pin and every earlier reply.
      pin.fill(0);
      root.fill(0);
      for (const r of replies) r.fill(0);
      replies.push(...answer);
      return answer;
    };
    const r = resolveProgram(root, lookup);
    assert.ok(r.ok, refusal(r));
    assert.deepEqual(t.log, [sha(OUTER), sha(TWICE), PIN_POLICY]);
    assert.equal(hex(programBytes(graphProgram(r.graph, 1))), TWICE);
    assert.deepEqual(out(runProgram(r.graph, twiceArgs(1, 2), ["decision"], null, R(withdrawStore(), []))), [["decision", verdictAt(2)]]);
  });
  test("a diamond looks up each pin once and checks each body once; inspection returns fresh copies", () => {
    const leaf = clean(program({ params: P_PARAMS, outputs: [decl.out("o", OK_T, opd("r"))] }));
    const LI = iface(P_PARAMS, [], [port("o", OK_T)]);
    const mid = (n: string) => clean(program({ params: P_PARAMS, imports: [imp(n, sha(leaf), LI)], outputs: [decl.out("o", OK_T, opd("r"))] }));
    const a = mid("x");
    const b = mid("y");
    const root = clean(program({ params: P_PARAMS, imports: [imp("A", sha(a), LI), imp("B", sha(b), LI)], outputs: [decl.out("o", OK_T, opd("r"))] }));
    const t = table([root, a, b, leaf]);
    const m = new ProgramWork();
    const r = resolveProgram(unhex(sha(root)), t.lookup, m);
    assert.ok(r.ok);
    assert.deepEqual(t.log, [sha(root), sha(a), sha(leaf), sha(b)]);
    assert.deepEqual([m.lookups, m.bodiesChecked, m.importEdges, graphPrograms(r.graph)], [4, 4, 4, 4]);
    // Bodies in order of first visit: root, A, its leaf, B; both mids import the one leaf.
    assert.deepEqual([graphImport(r.graph, 0, 0), graphImport(r.graph, 0, 1), graphImport(r.graph, 1, 0), graphImport(r.graph, 3, 0)], [1, 3, 2, 2]);
    const plan = graphProgram(r.graph, 0);
    programPin(plan).fill(0);
    programImport(plan, 0).pin.fill(0);
    programBytes(plan).fill(0);
    assert.equal(hex(programPin(plan)), sha(root));
    assert.equal(hex(programImport(plan, 0).pin), sha(a));
  });
  test("one graph and one meter across runs; a nested resolution and run inside callbacks stay independent", () => {
    const m = new ProgramWork();
    const t = table([TWICE, POLICY]);
    let nested: string | null = null;
    const r = resolveProgram(unhex(sha(TWICE)), (pin) => {
      if (nested === null) nested = refusal(resolveProgram(unhex(sha(GATE)), table([GATE, POLICY]).lookup, m));
      return t.lookup.call(undefined, pin);
    }, m);
    assert.ok(r.ok);
    assert.equal(nested, "ok");
    const s = withdrawStore();
    const inner: string[] = [];
    const pins = s.pins.get(Q1)!;
    s.pins.set(Q1, () => {
      if (inner.length === 0) inner.push(refusal(runProgram(r.graph, twiceArgs(3, 3), ["after"], null, R(withdrawStore(), []), m)));
      return pins();
    });
    const one = ran(runProgram(r.graph, twiceArgs(1, 2), ["before", "after"], null, R(s, []), m));
    assert.deepEqual(inner, ["ok"]);
    assert.deepEqual(runResults(one).map((v) => enc(v.value)), [verdictAt(1), verdictAt(2)]);
    const two = ran(runProgram(r.graph, twiceArgs(1, 2), ["before", "after"], null, R(withdrawStore(), []), m));
    assert.deepEqual(runResults(two).map((v) => enc(v.value)), [verdictAt(1), verdictAt(2)]);
    assert.notEqual(one, two);
  });
});

// ---------------------------------------------------------------------------------------------
// Limits: exact fits and one beyond, under lowered private bounds and small cases

/** CBOR data items of one framed item, counted by heads: a tag and its content are two. */
function items(h: string): number {
  const b = unhex(h);
  let at = 0;
  let n = 0;
  let pending = 1;
  while (pending > 0) {
    pending -= 1;
    n += 1;
    const ib = b[at++]!;
    const major = ib >> 5;
    const ai = ib & 0x1f;
    let len = ai;
    if (ai >= 24) {
      len = 0;
      for (let i = 0; i < 1 << (ai - 24); i += 1) len = len * 256 + b[at++]!;
    }
    if (major === 2 || major === 3) at += len;
    else if (major === 4) pending += len;
    else if (major === 6) pending += 1;
  }
  return n;
}
const limited = (o: Partial<typeof PROGRAM_LIMITS>) => lowered({ ...PROGRAM_LIMITS, ...o });
const seqLimits = (o: Partial<typeof LIMITS> & { useOctets?: number; uses?: number }): SequenceLimits => ({
  joint: { ...LIMITS, ...o },
  useOctets: o.useOctets ?? DEFAULT_SEQUENCE_LIMITS.useOctets,
  ...(o.uses === undefined ? {} : { uses: o.uses }),
});

describe("resolution limits", () => {
  const ITEMS = [OUTER, TWICE, POLICY];
  const go = (o: Partial<typeof PROGRAM_LIMITS>, extra: readonly (readonly [string, readonly string[]])[] = [], log: string[] = []) => {
    const t = table(ITEMS, extra);
    return resolveProgramWith(unhex(sha(OUTER)), (pin: Uint8Array) => {
      log.push(hex(pin));
      return t.lookup.call(undefined, pin);
    }, new ProgramWork(), limited(o));
  };
  test("imports per body: two fit at two, one stops", () => {
    const LI = iface(P_PARAMS, [], [port("o", OK_T)]);
    const two = unhex(clean(program({ params: P_PARAMS, imports: [imp("A", "11".repeat(32), LI), imp("B", "22".repeat(32), LI)], outputs: [decl.out("o", OK_T, opd("r"))] })));
    const plan = (n: number) => internalCheck(two, limited({ imports: n }));
    assert.equal(plan(2), "ok");
    assert.throws(() => plan(1), /1 imports/);
  });
  test("an expected interface keeps the parameter and port limits: exact fit and one beyond", () => {
    const two = unhex(clean(program({
      params: P_PARAMS, imports: [imp("A", "11".repeat(32), iface([...P_PARAMS, decl.param("s", "relation", OK_T)], [], [port("o", OK_T), port("p", OK_T)]))],
      outputs: [decl.out("o", OK_T, opd("r"))],
    })));
    assert.equal(internalCheck(two, limited({ parameters: 2, outputs: 2 })), "ok");
    assert.throws(() => internalCheck(two, limited({ parameters: 1, outputs: 2 })), /interface exceeds 1 parameters/);
    assert.throws(() => internalCheck(two, limited({ parameters: 2, outputs: 1 })), /interface exceeds 1 ports/);
  });
  test("pin lookups: three fit, two stop before the third lookup", () => {
    assert.equal(refusal(go({ lookups: 3 })), "ok");
    const log: string[] = [];
    assert.throws(() => go({ lookups: 2 }, [], log), /2 pin lookups/);
    assert.deepEqual(log, [sha(OUTER), sha(TWICE)]);
  });
  test("candidate views: four with a duplicate copy fit at four, stop at three before reading the entries", () => {
    const dup: [string, string[]][] = [[PIN_POLICY, [POLICY]]];
    assert.equal(refusal(go({ views: 4 }, dup)), "ok");
    assert.throws(() => go({ views: 3 }, dup), /3 candidate views/);
  });
  test("supplied octets, every copy counted: 3,110 fit and 3,109 stop", () => {
    assert.equal(1_010 + 1_163 + 937, 3_110);
    assert.equal(refusal(go({ supplied: 3_110 })), "ok");
    assert.throws(() => go({ supplied: 3_109 }), /3109 supplied octets/);
  });
  test("framed items summed over the distinct bodies: an exact fit and one fewer", () => {
    const total = ITEMS.reduce((n, h) => n + items(h), 0);
    assert.equal(refusal(go({ framed: total })), "ok");
    assert.throws(() => go({ framed: total - 1 }), new RegExp(`${total - 1} framed items`));
  });
});

/** checkProgramWith's outcome under lowered limits. */
const internalCheck = (bytes: Uint8Array, limits: typeof PROGRAM_LIMITS) => refusal(checkProgramWith(bytes, new ProgramWork(), limits));

describe("run limits across instances", () => {
  /** Level 0 exports r; level n calls level n − 1 twice and exports the first call's result. */
  const LI = iface(P_PARAMS, [], [port("o", OK_T)]);
  const levels = (n: number, o: { unused?: boolean } = {}) => {
    const out: string[] = [clean(program({ params: P_PARAMS, outputs: [decl.out("o", OK_T, opd("r"))] }))];
    for (let i = 1; i <= n; i += 1) {
      const next = out[i - 1]!;
      const c = (name: string) => decl.ins(name, call("next", [arg("r", "relation", opd("r"))], [], ["o"]));
      out.push(clean(program({
        params: P_PARAMS, imports: [imp("next", sha(next), LI)],
        instructions: [c("c0"), ...(o.unused === false ? [] : [c("c1")])],
        outputs: [decl.out("o", OK_T, opd("c0", "o"))],
      })));
    }
    return out;
  };
  const EMPTY = () => value(standalone(OK_T, "80"));
  test("declared instances: 2^(n+1) − 1 counts the unused second call; seven fit at seven and stop at six", () => {
    const chain = levels(2);
    const g = graphOf(chain[2]!, chain.slice(0, 2));
    const m = new ProgramWork();
    assert.equal(refusal(runProgramWith(g, [["r", EMPTY()]], ["o"], null, [], m, limited({ instances: 7 }))), "ok");
    // Executed: the root, its first call and that call's first call.
    assert.deepEqual([m.declaredInstances, m.instances, m.executedInstances], [7, 3, 3]);
    assert.throws(() => runProgramWith(g, [["r", EMPTY()]], ["o"], null, [], new ProgramWork(), limited({ instances: 6 })), /6 call instances/);
  });
  test("at the default ceiling 255 fit and 511 stop before allocating; an uncalled import adds none", () => {
    const chain = levels(8);
    assert.equal(refusal(runProgram(graphOf(chain[7]!, chain.slice(0, 7)), [["r", EMPTY()]], ["o"], null, [])), "ok");
    const m = new ProgramWork();
    assert.throws(() => runProgram(graphOf(chain[8]!, chain.slice(0, 8)), [["r", EMPTY()]], ["o"], null, [], m), /256 call instances/);
    // Saturated just above the ceiling, and nothing allocated.
    assert.deepEqual([m.declaredInstances, m.instances], [257, 0]);
    const leaf = chain[0]!;
    const uncalled = clean(program({ params: P_PARAMS, imports: [imp("next", sha(leaf), LI)], outputs: [decl.out("o", OK_T, opd("r"))] }));
    const mu = new ProgramWork();
    ran(runProgramWith(graphOf(uncalled, [leaf]), [["r", EMPTY()]], ["o"], null, [], mu, limited({ instances: 1 })));
    assert.deepEqual([mu.declaredInstances, mu.instances], [1, 1]);
    // One call only: the unused one is a declaration; without it three levels need four.
    const single = levels(3, { unused: false });
    const ms = new ProgramWork();
    ran(runProgramWith(graphOf(single[3]!, single.slice(0, 3)), [["r", EMPTY()]], ["o"], null, [], ms, limited({ instances: 4 })));
    assert.equal(ms.declaredInstances, 4);
  });
  test("the run stops before the first excess node in values, an argument or a child operation", () => {
    const g = graphOf(TWICE, [POLICY]);
    // obs spends two steps. The first argument spends one, then the first policy spends 37.
    // The second argument is step 41. Its policy projects the last verdict at step 78.
    for (const occurrences of [0, 1, 2, 3, 40, 41, 77]) {
      const m = new ProgramWork();
      const log: Call[] = [];
      assert.throws(() => runProgramWith(g, twiceArgs(1, 2), ["before", "after"], null,
        R(withdrawStore(), log), m, limited({ occurrences })), /executed expression occurrences/);
      assert.equal(m.expressions.executed, occurrences);
      assert.deepEqual(log, occurrences < 3 ? [] : [...callsAt(Q0), ...callsAt(Q1)]);
    }
  });
  test("run-wide expression occurrences and operand rows across two calls: exact fits and one beyond", () => {
    const proj = clean(program({
      params: [decl.param("q", "relation", I_T)],
      instructions: [decl.ins("p", I_.project(opd("q"), X.record(["ref", X.field(X.row, "ref")])))],
      outputs: [decl.out("a", I_T, opd("p", "rows"))],
    }));
    const PI = iface([decl.param("q", "relation", I_T)], [], [port("a", I_T)]);
    const parent = clean(program({
      params: [decl.param("q", "relation", I_T)], imports: [imp("proj", sha(proj), PI)],
      instructions: [0, 1].map((i) => decl.ins(`c${i}`, call("proj", [arg("q", "relation", opd("q"))], [], ["a"]))),
      outputs: [decl.out("a", I_T, opd("c0", "a")), decl.out("b", I_T, opd("c1", "a"))],
    }));
    const g = graphOf(parent, [proj]);
    const args = (): [string, Value][] => [["q", value(qValue([o1]))]];
    const runWith = (o: Partial<typeof PROGRAM_LIMITS>, m = new ProgramWork()) => runProgramWith(g, args(), ["a", "b"], null, [], m, limited(o));
    // Three occurrences per row and call: 6. Rows: each call's argument and each projection's operand: 4.
    const m = new ProgramWork();
    assert.equal(refusal(runWith({ occurrences: 6, operandRows: 4 }, m)), "ok");
    assert.deepEqual([m.expressions.executed, m.operandRows], [6, 4]);
    const stopped = new ProgramWork();
    assert.throws(() => runWith({ occurrences: 5 }, stopped), /5 executed expression occurrences/);
    assert.equal(stopped.expressions.executed, 5);
    assert.throws(() => runWith({ operandRows: 3 }), /3 operand rows/);
    // Totals stay local to a run on a shared meter: a second run fits the same bounds.
    assert.equal(refusal(runWith({ occurrences: 6, operandRows: 4 }, m)), "ok");
  });
  test("sixteen demanded steps across instances fit; eighteen stop before any callback", () => {
    const reads = (n: number) => clean(program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
      instructions: Array.from({ length: n }, (_, i) => decl.ins(`r${i}`, I_.read("s", "body", opd("q")))),
      outputs: Array.from({ length: n }, (_, i) => decl.out(`o${i}`, H_T, opd(`r${i}`, "rows"))),
    }));
    const RI = (n: number) => iface([decl.param("q", "relation", I_T)], [decl.slot("s")], Array.from({ length: n }, (_, i) => port(`o${i}`, H_T)));
    const parent = (n: number) => clean(program({
      params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")], imports: [imp("reads", sha(reads(n)), RI(n))],
      instructions: [0, 1].map((i) => decl.ins(`c${i}`, call("reads", [arg("q", "relation", opd("q"))], [src("s", "s")], Array.from({ length: n }, (_, j) => `o${j}`)))),
      outputs: [decl.out("a", H_T, opd("c0", "o0")), decl.out("b", H_T, opd("c1", "o0"))],
    }));
    const args = (): [string, Value][] => [["q", value(qValue([]))]];
    const m = new ProgramWork();
    assert.equal(refusal(runProgram(graphOf(parent(8), [reads(8)]), args(), ["a", "b"], null, R(store(), [], true), m)), "ok");
    assert.equal(m.steps, 16);
    const log: Call[] = [];
    assert.throws(() => runProgram(graphOf(parent(9), [reads(9)]), args(), ["a", "b"], null, R(store(), log, true)), /16 steps/);
    assert.deepEqual(log, []);
  });
  test("one set of acquisition limits across instances: uses, question octets, candidates, delivered octets and demands", () => {
    const TW = graphOf(TWICE, [POLICY]);
    const all = ["before", "after", "support"];
    const go = (o: Parameters<typeof seqLimits>[0], log: Call[] = []) =>
      runProgramWith(TW, twiceArgs(1, 2), all, null, R(withdrawStore(), log), new ProgramWork(), PROGRAM_LIMITS, seqLimits(o));
    const both = [...callsAt(Q0), ...callsAt(Q1)];
    assert.equal(refusal(go({ uses: 4 })), "ok");
    const l1: Call[] = [];
    assert.throws(() => go({ uses: 3 }, l1), /more than 3 uses/);
    assert.deepEqual(l1, both);
    assert.equal(refusal(go({ useOctets: 358 })), "ok");
    assert.throws(() => go({ useOctets: 357 }), /357 octets of questions/);
    assert.equal(refusal(go({ candidates: 10 })), "ok");
    assert.throws(() => go({ candidates: 9 }), /9 candidates/);
    assert.equal(refusal(go({ octets: 2_944 })), "ok");
    assert.throws(() => go({ octets: 2_943 }), /2943 octets/);
    assert.equal(refusal(go({ demands: 2 })), "ok");
    const l2: Call[] = [];
    assert.throws(() => go({ demands: 1 }, l2), /1 demands/);
    assert.deepEqual(l2, callsAt(Q0));
  });

  // Computed keys first, then root keys forwarded through two calls, or a call's port.
  const MID = clean(program({
    params: [Q_PARAM], slots: [decl.slot("s")], imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE)],
    instructions: [decl.ins("c", call("Body", [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"]))],
    outputs: [decl.out("result", H_T, opd("c", "result"))],
  }));
  const REF_ROW = ar("0e", ar(ar(tx("ref"), "06")));
  const mixed = (second: "forwarded" | "echo" | "echo-body") => clean(program({
    params: [decl.param("r", "value", "06"), decl.param("keys", "relation", I_T)], slots: [decl.slot("s")],
    imports: second === "forwarded" ? [imp("mid", sha(MID), BODY_IFACE)] : [imp("echo", sha(ECHO), ECHO_IFACE), imp("Body", sha(BODY_PROGRAM), BODY_IFACE)],
    instructions: [
      decl.ins("v", ar(tx("values"), REF_ROW, ar(X.record(["ref", X.param("r")])))),
      decl.ins("computed", I_.read("s", "body", opd("v", "rows"))),
      ...(second === "forwarded"
        ? [decl.ins("m", call("mid", [arg("q", "relation", opd("keys"))], [src("s", "s")], ["result"]))]
        : [
          decl.ins("e", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("keys"))], [], ["kept"])),
          second === "echo"
            ? decl.ins("m", I_.read("s", "body", opd("e", "kept")))
            : decl.ins("m", call("Body", [arg("q", "relation", opd("e", "kept"))], [src("s", "s")], ["result"])),
        ]),
    ],
    outputs: [decl.out("a", H_T, opd("computed", "rows")), decl.out("b", H_T, opd("m", second === "echo" ? "rows" : "result"))],
  }));
  const mixedArgs = (): [string, Value][] => [["r", value(REPORT)], ["keys", value(qValue([o1]))]];
  test("forwarded root keys are reserved before any callback: one use for two one-key reads stops before the first pin", () => {
    const g = graphOf(mixed("forwarded"), [MID, BODY_PROGRAM]);
    const go = (uses: number, log: Call[]) => runProgramWith(g, mixedArgs(), ["a", "b"], null, R(withdrawStore(), log), new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses }));
    assert.equal(refusal(go(2, [])), "ok");
    const log: Call[] = [];
    assert.throws(() => go(1, log), /more than 1 uses/);
    assert.deepEqual(log, []);
  });
  for (const second of ["echo", "echo-body"] as const) {
    test(`keys from Echo's kept port are computed (${second}): the first read completes before the second stops`, () => {
      const g = graphOf(mixed(second), [ECHO, BODY_PROGRAM]);
      const go = (uses: number, log: Call[]) => runProgramWith(g, mixedArgs(), ["a", "b"], null, R(withdrawStore(), log), new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses }));
      assert.equal(refusal(go(2, [])), "ok");
      const log: Call[] = [];
      assert.throws(() => go(1, log), /more than 1 uses/);
      assert.deepEqual(log, callsAt(Q0));
    });
  }
});

// ---------------------------------------------------------------------------------------------
// One named test per fault of docs/alg2/3-41-calls.md, evidence 6. Each runs alone.

describe("faults", () => {
  const LI = iface(P_PARAMS, [], [port("o", OK_T)]);
  const leaf = (instructions: string[] = []) => clean(program({ params: P_PARAMS, instructions, outputs: [decl.out("o", OK_T, opd("r"))] }));
  const rootOf = (imports: string[]) => clean(program({ params: P_PARAMS, imports, outputs: [decl.out("keep", OK_T, opd("r"))] }));
  const TW = () => graphOf(TWICE, [POLICY]);

  test("fault: pick the matching copy among unequal entries", () => {
    for (const pair of [[PROGRAM_P, PROGRAM_Q], [PROGRAM_Q, PROGRAM_P]]) {
      assert.equal(refusal(resolveIn(PARENT_P, [PARENT_P], [[PIN_P, pair]])), `invalid-program ${at("imports", 0)}`);
    }
  });
  test("fault: skip an unused import", () => {
    const root = rootOf([imp("A", sha(leaf()), LI)]);
    assert.equal(refusal(resolveIn(root, [root])), `invalid-program ${at("imports", 0)}`);
  });
  test("fault: check profile before all framing", () => {
    const g3 = PROGRAM_P.slice(0, 40) + "03" + PROGRAM_P.slice(42);
    const cut = PROGRAM_Q.slice(0, -2);
    const root = rootOf([imp("a", sha(g3), P_IFACE), imp("b", sha(cut), P_IFACE)]);
    assert.equal(refusal(resolveIn(root, [root, g3, cut])), "invalid-encoding");
  });
  test("fault: ignore a pin in a malformed declaration", () => {
    const g3 = PROGRAM_P.slice(0, 40) + "03" + PROGRAM_P.slice(42);
    const root = rootOf([ar(tx("A"), bs(sha(g3)), P_IFACE, "f6")]);
    assert.equal(refusal(resolveIn(root, [root, g3])), `unsupported ${at("imports", 0)}`);
  });
  test("fault: check a child before its interface", () => {
    const bad = leaf([decl.ins("x", I_.where(opd("nothing"), OK_FIELD))]);
    const wrong = iface(P_PARAMS, [], [port("other", OK_T)]);
    const root = rootOf([imp("A", sha(bad), wrong)]);
    assert.equal(refusal(resolveIn(root, [root, bad])), `invalid-program ${at("imports", 0)}`);
  });
  test("fault: skip the second interface for a shared child", () => {
    const c = leaf();
    const root = rootOf([imp("A", sha(c), LI), imp("B", sha(c), iface(P_PARAMS, [], [port("other", OK_T)]))]);
    assert.equal(refusal(resolveIn(root, [root, c])), `invalid-program ${at("imports", 1)}`);
  });
  test("fault: count the same body twice", () => {
    const c = leaf();
    const root = rootOf([imp("A", sha(c), LI), imp("B", sha(c), LI)]);
    const m = new ProgramWork();
    const r = resolveIn(root, [root, c], [], m);
    assert.ok(r.ok);
    assert.deepEqual([m.bodiesChecked, m.importEdges, m.framedBodies, graphPrograms(r.graph)], [2, 2, 2, 2]);
    assert.equal(m.declarations, 2 + 1 + 2 + 1);
  });
  test("fault: accept reordered arguments", () => {
    const zParams = [decl.param("z", "relation", OK_T), decl.param("a", "relation", OK_T)];
    const caller = clean(program({
      params: P_PARAMS, imports: [imp("c", "11".repeat(32), iface(zParams, [], [port("y", OK_T)]))],
      instructions: [decl.ins("k", call("c", [arg("a", "relation", opd("r")), arg("z", "relation", opd("r"))], [], ["y"]))],
      outputs: [decl.out("o", OK_T, opd("k", "y"))],
    }));
    assert.equal(check(caller), `invalid-program ${at("instructions", 0)}`);
  });
  test("fault: accept reversed selected ports", () => {
    const caller = clean(program({
      params: P_PARAMS, imports: [imp("c", "11".repeat(32), iface(P_PARAMS, [], [port("y", OK_T), port("b", OK_T)]))],
      instructions: [decl.ins("k", call("c", [arg("r", "relation", opd("r"))], [], ["b", "y"]))],
      outputs: [decl.out("o", OK_T, opd("k", "y"))],
    }));
    assert.equal(check(caller), `invalid-program ${at("instructions", 0)}`);
  });
  test("fault: allow an unselected port", () => {
    const exported = clean(gate(PIN_POLICY, [decl.out("before", W_T, opd("check", "support"))]));
    assert.equal(check(exported), `invalid-program ${at("outputs", 0)}`);
  });
  test("fault: capture a caller name", () => {
    // The child names the caller's parameter f; the child declares no f.
    const child = clean(program({ params: P_PARAMS, instructions: [decl.ins("w", I_.where(opd("r"), X.param("f")))], outputs: [decl.out("o", OK_T, opd("w", "rows"))] }));
    const root = clean(program({
      params: [...P_PARAMS, decl.param("f", "value", "00")], imports: [imp("C", sha(child), LI)],
      instructions: [decl.ins("k", call("C", [arg("r", "relation", opd("r"))], [], ["o"]))],
      outputs: [decl.out("o", OK_T, opd("k", "o"))],
    }));
    assert.equal(refusal(resolveIn(root, [root, child])), `invalid-program ${path(["imports", 0], ["instructions", 0])}`);
  });
  test("fault: conflate two result labels", () => {
    const split = clean(program({
      params: P_PARAMS,
      instructions: [decl.ins("t", I_.where(opd("r"), OK_FIELD)), decl.ins("f", I_.where(opd("r"), X.not(OK_FIELD)))],
      outputs: [decl.out("t", OK_T, opd("t", "rows")), decl.out("f", OK_T, opd("f", "rows"))],
    }));
    const caller = clean(program({
      params: P_PARAMS, imports: [imp("split", sha(split), iface(P_PARAMS, [], [port("t", OK_T), port("f", OK_T)]))],
      instructions: [
        decl.ins("c", call("split", [arg("r", "relation", opd("r"))], [], ["t", "f"])),
        decl.ins("m", I_.match(opd("c", "t"), opd("c", "f"), X.literal("00", "f5"), X.literal("00", "f5"), "present")),
      ],
      outputs: [decl.out("o", OK_T, opd("m", "rows"))],
    }));
    assert.deepEqual(out(runProgram(graphOf(caller, [split]), [["r", value(standalone(OK_T, ar(ar("f5"))))]], ["o"], null, [])), [["o", clean(standalone(OK_T, "80"))]]);
  });
  test("fault: drop an unused argument producer", () => {
    const parent = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")], imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
      instructions: [
        decl.ins("body", I_.read("catalog", "body", opd("keys"))),
        decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
        decl.ins("c", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("seen", "rows"))], [], ["kept"])),
      ],
      outputs: [decl.out("repeated", I_T, opd("c", "kept"))],
    }));
    assert.equal(refusal(runProgram(graphOf(parent, [ECHO]), [["keys", KX()]], ["repeated"], null, [catalog("C", C1, [], { body: "withhold" })])), `incomplete ${ins(0)}`);
  });
  test("fault: demand only caller-used outputs", () => {
    // The call selects present and marked; the parent uses present only. Marked still demands the pointers read.
    const parent = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")], imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
      instructions: [decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present", "marked"]))],
      outputs: [decl.out("queue", I_T, opd("c", "present"))],
    }));
    assert.equal(refusal(runProgram(graphOf(parent, [INSPECT]), [["keys", KX()]], ["queue"], null, [catalog("C", C1, [], { pointers: "withhold" })])), `incomplete ${ins(0, 2)}`);
  });
  test("fault: run an unmarked call", () => {
    const log: Call[] = [];
    const m = new ProgramWork();
    const run = ran(runProgram(TW(), twiceArgs(1, 2), ["before"], null, R(withdrawStore(), log), m));
    assert.deepEqual([runInstances(run), m.executedInstances, m.valueArguments], [2, 2, 1]);
    assert.deepEqual(runCall(run, 0, 2), { executed: false });
  });
  test("fault: reuse a result at another call with different arguments", () => {
    assert.deepEqual(out(runProgram(TW(), twiceArgs(1, 3), ["before", "after"], null, R(withdrawStore(), []))), [["before", verdictAt(1)], ["after", verdictAt(3)]]);
  });
  test("fault: reuse the first call's relation argument", () => {
    const parent = clean(program({
      params: [decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)], slots: [decl.slot("lab")],
      imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE)],
      instructions: [
        decl.ins("one", call("Body", [arg("q", "relation", opd("first"))], [src("s", "lab")], ["result"])),
        decl.ins("two", call("Body", [arg("q", "relation", opd("second"))], [src("s", "lab")], ["result"])),
      ],
      outputs: [decl.out("a", H_T, opd("one", "result")), decl.out("b", H_T, opd("two", "result"))],
    }));
    const s = store();
    offer(s, bodyQ("52", "09", o1), H_O1, [O1]);
    offer(s, bodyQ("52", "09", e), EMPTY_H, []);
    const r = runProgram(graphOf(parent, [BODY_PROGRAM]), [["first", value(qValue([o1]))], ["second", value(qValue([e]))]], ["a", "b"], null,
      [column("R", { source: "52", revision: "09", boundary: "01" }, s, [])]);
    assert.deepEqual(out(r), [["a", H_O1], ["b", EMPTY_H]]);
  });
  test("fault: lose a call prefix", () => {
    assert.equal(refusal(runProgram(graphOf(GATE, [POLICY]), [["report", value(REPORT)], ["g", value(G[1])]], ["before"], null, R(withdrawStore({ withhold: "proof" }), []))), `incomplete ${ins(1, 1)}`);
  });
  test("fault: prefix execution by the import", () => {
    // The import is ordinal 0; the call instruction is 2.
    assert.equal(refusal(runProgram(TW(), twiceArgs(1, 2), ["after"], null, R(withdrawStore({ withhold: "proof" }), []))), `incomplete ${ins(2, 1)}`);
  });
  test("fault: restart identity at a call", () => {
    // One column: the parent accepts x's body; inside the call a failed answer supplies another body filed at x.
    const B = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
    const L: Cat = { source: "4c", revision: "01" };
    const sl = store();
    listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [B]);
    const parent = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("s")], imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
      instructions: [
        decl.ins("body", I_.read("s", "body", opd("keys"))),
        decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
        decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "s")], ["result"])),
      ],
      outputs: [decl.out("out", P_T, opd("c", "result"))],
    }));
    const identify = (ref: Uint8Array) => (hex(ref) === sha(B) ? unhex(x) : ref);
    const cols = [column("L", { ...L, boundary: "01" }, sl, [])];
    assert.equal(refusal(runSymbolic(graphOf(parent, [PTR_CHILD]), [["keys", KX()]], ["out"], null, cols, identify)), `identity-conflict ${ins(2, 0)}`);
  });
  test("fault: restart inventory at a call", () => {
    const parent = clean(program({
      params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")], imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
      instructions: [
        decl.ins("body", I_.read("evidence", "body", opd("keys"))),
        decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
        decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "evidence")], ["result"])),
      ],
      outputs: [decl.out("o", P_T, opd("c", "result"))],
    }));
    assert.equal(refusal(runProgram(graphOf(parent, [PTR_CHILD]), [["keys", KX()]], ["o"], null, [catalog("C", C1, [], { pointers: "supply", qual: "01", pointerQual: "02" })])), `incomplete ${ins(2, 0)}`);
  });
  test("fault: restart implied checks at a call", () => {
    // Body's empty answer, then Proof's row implying O1's header: only a check across calls sees it.
    const s = store();
    offer(s, Q0, EMPTY_H, []);
    offer(s, Q1, P_O1, [O1]);
    const parent = clean(program({
      params: [Q_PARAM], slots: [decl.slot("s")],
      imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE), imp("Proof", sha(PROOF_PROGRAM), PROOF_IFACE)],
      instructions: [
        decl.ins("cb", call("Body", [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"])),
        decl.ins("cp", call("Proof", [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"])),
      ],
      outputs: [decl.out("zero", H_T, opd("cb", "result")), decl.out("one", PROOF_SET_T, opd("cp", "result"))],
    }));
    assert.equal(refusal(runProgram(graphOf(parent, [BODY_PROGRAM, PROOF_PROGRAM]), [["q", value(qValue([o1]))]], ["zero", "one"], null, R(s, []))), `incomplete ${ins(1, 0)}`);
  });
  test("fault: forget a child's evidence on return", () => {
    const s = store();
    offer(s, Q0, EMPTY_H, []);
    offer(s, Q1, P_O1, [O1]);
    const parent = clean(program({
      params: [Q_PARAM], slots: [decl.slot("s")], imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE)],
      instructions: [
        decl.ins("cb", call("Body", [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"])),
        decl.ins("hp", I_.read("s", "proof", opd("q"))),
      ],
      outputs: [decl.out("zero", H_T, opd("cb", "result")), decl.out("one", PROOF_SET_T, opd("hp", "rows"))],
    }));
    assert.equal(refusal(runProgram(graphOf(parent, [BODY_PROGRAM]), [["q", value(qValue([o1]))]], ["zero", "one"], null, R(s, []))), `incomplete ${ins(1)}`);
  });
  test("fault: ask twice for one question", () => {
    const log: Call[] = [];
    ran(runProgram(TW(), twiceArgs(1, 2), ["before", "after"], null, R(withdrawStore(), log)));
    assert.deepEqual(log, [...callsAt(Q0), ...callsAt(Q1)]);
  });
  test("fault: drop the second use", () => {
    const run = ran(runProgram(TW(), twiceArgs(1, 2), ["before", "after"], null, R(withdrawStore(), [])));
    assert.deepEqual([sitesOf(run), entriesOf(run)], [["1/0", "1/1", "2/0", "2/1"], [0, 1, 0, 1]]);
  });
  test("fault: reserve a forwarded root key too late", () => {
    const mid = clean(program({
      params: [Q_PARAM], slots: [decl.slot("s")], imports: [imp("Body", sha(BODY_PROGRAM), BODY_IFACE)],
      instructions: [decl.ins("c", call("Body", [arg("q", "relation", opd("q"))], [src("s", "s")], ["result"]))],
      outputs: [decl.out("result", H_T, opd("c", "result"))],
    }));
    const root = clean(program({
      params: [decl.param("r", "value", "06"), decl.param("keys", "relation", I_T)], slots: [decl.slot("s")],
      imports: [imp("mid", sha(mid), BODY_IFACE)],
      instructions: [
        decl.ins("v", ar(tx("values"), ar("0e", ar(ar(tx("ref"), "06"))), ar(X.record(["ref", X.param("r")])))),
        decl.ins("computed", I_.read("s", "body", opd("v", "rows"))),
        decl.ins("m", call("mid", [arg("q", "relation", opd("keys"))], [src("s", "s")], ["result"])),
      ],
      outputs: [decl.out("a", H_T, opd("computed", "rows")), decl.out("b", H_T, opd("m", "result"))],
    }));
    const log: Call[] = [];
    assert.throws(() => runProgramWith(graphOf(root, [mid, BODY_PROGRAM]), [["r", value(REPORT)], ["keys", value(qValue([o1]))]], ["a", "b"], null,
      R(withdrawStore(), log), new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses: 1 })), /more than 1 uses/);
    assert.deepEqual(log, []);
  });
  test("fault: reset the use allowance per child", () => {
    const log: Call[] = [];
    assert.throws(() => runProgramWith(TW(), twiceArgs(1, 2), ["before", "after"], null, R(withdrawStore(), log), new ProgramWork(), PROGRAM_LIMITS, seqLimits({ uses: 3 })), /more than 3 uses/);
  });
  test("fault: count one instance per pin", () => {
    // Twice calls the one policy body twice: three instances, two bodies.
    const m = new ProgramWork();
    assert.throws(() => runProgramWith(TW(), twiceArgs(1, 2), ["before"], null, R(withdrawStore(), []), m, limited({ instances: 2 })), /2 call instances/);
    assert.equal(m.declaredInstances, 3);
  });
  test("fault: expose a child run after a later refusal", () => {
    const r = runProgram(TW(), twiceArgs(1, 2), ["before", "after"], null, R(withdrawStore({ withhold: "proof" }), []));
    assert.deepEqual(r, { ok: false, reason: "incomplete", site: [["instructions", 1], ["instructions", 1]] });
    assert.deepEqual(Object.keys(r), ["ok", "reason", "site"]);
  });
});
