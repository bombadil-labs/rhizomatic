// Slice 4.1 (docs/alg2/4-1-observed-outputs.md): which records produced this answer? Observation
// cases §§1, 7, 9 and 10, the filter cases of result bytes §1 and the comparison rules of 10 §1.
// Every expected outcome below is derived by hand in ./observed-fixture.ts or in the comments here
// before any witness call: the marks of 09 §5 by a hand model, values by the hand encoder, and the
// comparison outcomes from the tables of the vectors. The witness is never consulted for an
// expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit, Unimplemented } from "../src/restricted.ts";
import { encodeValue, makeValue, ValueWork, type Value } from "../src/value.ts";
import {
  checkProgram, ProgramWork, runCall, runCandidate, runDecision, runDecisions, runInstanceInstruction, runObserved, runProgramContext,
  runProgramObserved, runResults,
  type ContextColumn, type Decision, type ObservedResult, type ProgramGraph, type ProgramPlan,
} from "../src/program.ts";
import * as internal from "../src/internal/observation.ts";
import { lowered, PROGRAM_LIMITS, runObservedWith } from "../src/internal/program.ts";
import {
  compareObservations, isObservation, Observation, observationField, observationFields, observationForm, observationLabels, observationRefusal,
  ObservationWork, projectObservation,
} from "../src/observation.ts";
import { listed } from "./computed-fixture.ts";
import { call, arg, catQ, ECHO, ECHO_IFACE, iface, imp, INSPECT, INSPECT_IFACE, src, X_HEADERS, X_POINTERS, XB, x, type Cat } from "./calls-fixture.ts";
import { column, decl, I_, I_T, opd, program, PROGRAM_P, PROGRAM_Q, qValue, standalone, store, X, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { EMPTY_H } from "./calls-fixture.ts";
import {
  ar, assignments, clean, FALSE_ROW, hex, NO_ROWS, ONE_ROW, sha, T, tx, TWIN, TWIN7, TWIN7_LABELS, TWIN_INS, TWIN_LABELS, TWIN_OPERAND,
  TWIN_PARAMS, twinInstructions, twinMarks, unhex, value,
} from "./observed-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Helpers

const enc = (v: Value) => hex(encodeValue(v).bytes);
const planOf = (h: string): ProgramPlan => {
  const c = checkProgram(unhex(h));
  assert.ok(c.ok, "the hand program checks");
  return c.plan;
};
const site = (r: ObservedResult) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);
const ROOT = "invalid-binding []";
type Level = "answer" | "candidates";

interface Go {
  args?: [string, Value][];
  labels?: readonly string[];
  candidates?: readonly string[];
  level?: Level;
  table?: ContextColumn[];
  bind?: [string, number[]][];
  decide?: (d: Decision) => boolean | undefined;
  meter?: ProgramWork;
}
/** Observe a plan or graph with no restrictions; every decision permitted unless given. */
const observe = (p: ProgramPlan | ProgramGraph, o: Go = {}): ObservedResult =>
  runProgramObserved(p, o.args ?? [], o.labels ?? [], o.level ?? "candidates", null, o.table ?? [], o.bind ?? [], [], o.decide ?? (() => true),
    o.candidates ?? [], o.meter);
const labelsOf = (obs: Observation, record: Level) => observationLabels(obs, record);
const fieldsOf = (obs: Observation, record: Level) =>
  Array.from({ length: observationFields(obs, record) }, (_, i) => {
    const f = observationField(obs, record, i);
    return [f.label, enc(f.value)];
  });
const cmp = (a: Observation | null, b: Observation | null, level: Level, meter?: ObservationWork) => compareObservations(a, b, level, meter);
const succeeded = (r: ObservedResult) => {
  assert.ok(r.ok, `observed run succeeds: ${site(r)}`);
  return r;
};

// ---------------------------------------------------------------------------------------------
// §9 Twin

const TWIN_PLAN = planOf(TWIN);
const TWIN7_PLAN = planOf(TWIN7);
const twinArgs = (shared: boolean, rows: string): [string, Value][] => {
  const r = value(rows);
  return [["r", r], ["t", shared ? r : value(rows)]];
};

describe("observation §9: Twin, by hand", () => {
  test("Twin: 297 octets and the published pin", () => {
    assert.deepEqual([unhex(TWIN).length, sha(TWIN)], [297, "f30983769d20bb67549232816368a94e8eaa893889bb9f6790bd5024efddb1d3"]);
  });
  test("the hand model: 665 assignments with an answer, 177 valid, 488 refusals, 120 instructions without candidates", () => {
    const all = assignments(TWIN_LABELS).filter((a) => a.answers.length > 0);
    assert.equal(assignments(TWIN_LABELS).length, 729);
    assert.equal(all.length, 665);
    const valid = all.filter((a) => {
      const marks = twinMarks(a.answers);
      return a.candidates.every((c) => marks.has(TWIN_OPERAND[c]!));
    });
    assert.deepEqual([valid.length, all.length - valid.length], [177, 488]);
    const plain = all.filter((a) => a.candidates.length === 0);
    assert.equal(plain.length, 63);
    assert.equal(plain.reduce((n, a) => n + twinInstructions(twinMarks(a.answers)).length, 0), 120);
    // The named cases.
    const qualifies = (answers: string[], c: string) => twinMarks(answers).has(TWIN_OPERAND[c]!);
    assert.deepEqual(["also", "input", "copy", "other", "pass"].map((c) => qualifies(["keep"], c)), [true, true, false, false, false]);
    assert.deepEqual(["keep", "also"].map((c) => qualifies(["pass"], c)), [true, true]);
    assert.deepEqual(["keep", "pass", "direct", "other"].map((c) => qualifies(["input"], c)), [false, false, true, false]);
  });
});

describe("observation §9: Twin, every assignment at both levels", () => {
  for (const level of ["answer", "candidates"] as const) {
    for (const [inputs, rows, shared] of [["shared one-row", ONE_ROW, true], ["separate one-row", ONE_ROW, false], ["empty", NO_ROWS, true]] as const) {
      test(`${level}, ${inputs} inputs: 177 valid, 488 root refusals before any instruction, marks and runs as the hand model`, () => {
        const all = assignments(TWIN_LABELS).filter((a) => a.answers.length > 0);
        let valid = 0;
        let refused = 0;
        let plainRuns = 0;
        for (const a of all) {
          const meter = new ProgramWork();
          const decisions: Decision[] = [];
          const r = observe(TWIN_PLAN, {
            args: twinArgs(shared, rows), labels: a.answers, candidates: a.candidates, level, meter,
            decide: (d) => (decisions.push(d), true),
          });
          const marks = twinMarks(a.answers);
          const expectValid = a.candidates.every((c) => marks.has(TWIN_OPERAND[c]!));
          const runs = twinInstructions(marks);
          const tag = `${a.answers.join(",")} / ${a.candidates.join(",")}`;
          // One root walk: one mark per marked instruction, at most once; every refusal still walks.
          assert.equal(meter.marked, runs.length, `${tag}: marks`);
          assert.equal(decisions.length, 1, `${tag}: only the execution decision`);
          if (!expectValid) {
            refused += 1;
            assert.equal(site(r), ROOT, tag);
            assert.equal(meter.executed, 0, `${tag}: no instruction`);
            assert.equal(observationForm(r.observation), "refusal");
            continue;
          }
          valid += 1;
          const ok = succeeded(r);
          assert.equal(meter.executed, runs.length, `${tag}: executed`);
          if (a.candidates.length === 0) plainRuns += meter.executed;
          // Labels in root declaration order, whatever the caller's order.
          const order = (xs: readonly string[]) => TWIN_LABELS.filter((l) => xs.includes(l));
          assert.deepEqual(labelsOf(ok.observation, "answer"), order(a.answers), tag);
          assert.equal(observationForm(ok.observation), level);
          if (level === "candidates") assert.deepEqual(labelsOf(ok.observation, "candidates"), order(a.candidates), tag);
          else assert.throws(() => observationFields(ok.observation, "candidates"), TypeError);
          // Every field carries the one input value with its full type.
          for (const rec of level === "candidates" ? ["answer", "candidates"] as const : ["answer"] as const) {
            for (const [, v] of fieldsOf(ok.observation, rec)) assert.equal(v, clean(rows), tag);
          }
          // The local run keeps both selections and links each candidate to its checked operand.
          assert.deepEqual(runObserved(ok.run), { level, answer: order(a.answers), candidates: order(a.candidates) });
          order(a.candidates).forEach((c, i) => {
            const k = runCandidate(ok.run, i);
            const operand = TWIN_OPERAND[c]!;
            assert.equal(k.label, c);
            assert.equal(k.output, TWIN_LABELS.indexOf(c as never));
            if (operand === "r" || operand === "t") assert.deepEqual(k.operand, { kind: "parameter", parameter: operand === "r" ? 0 : 1 });
            else {
              const instruction = ["f", "g", "h"].indexOf(operand);
              assert.deepEqual(k.operand, { kind: "instruction", instruction, label: "rows" });
              const local = runInstanceInstruction(ok.run, 0, instruction);
              assert.ok(local.executed);
              assert.equal(local.value, k.value, `${tag}: the candidate is the executed result itself`);
            }
            assert.equal(enc(k.value), clean(rows));
          });
          // The run's selected results are just the answers.
          assert.deepEqual(runResults(ok.run).map((x2) => x2.label), order(a.answers));
        }
        assert.deepEqual([valid, refused, plainRuns], [177, 488, 120]);
      });
    }
  }

  test("keep alone: also and input qualify; copy, other and pass do not; pass alone: keep and also together", () => {
    const args = twinArgs(true, ONE_ROW);
    for (const c of ["also", "input"]) assert.ok(observe(TWIN_PLAN, { args, labels: ["keep"], candidates: [c] }).ok, c);
    for (const c of ["copy", "other", "pass"]) assert.equal(site(observe(TWIN_PLAN, { args, labels: ["keep"], candidates: [c] })), ROOT, c);
    const r = succeeded(observe(TWIN_PLAN, { args, labels: ["pass"], candidates: ["also", "keep"] }));
    assert.deepEqual(labelsOf(r.observation, "candidates"), ["keep", "also"]);
  });
  test("input alone cannot bring f into demand, even designating keep and pass; the seventh label qualifies with input alone, other does not", () => {
    const args = twinArgs(true, ONE_ROW);
    const meter = new ProgramWork();
    assert.equal(site(observe(TWIN_PLAN, { args, labels: ["input"], candidates: ["keep", "pass"], meter })), ROOT);
    assert.deepEqual([meter.marked, meter.executed, meter.parameterMarks], [0, 0, 1]);
    const seven = succeeded(observe(TWIN7_PLAN, { args, labels: ["input"], candidates: ["direct"] }));
    assert.deepEqual(fieldsOf(seven.observation, "candidates"), [["direct", clean(ONE_ROW)]]);
    assert.deepEqual(runCandidate(seven.run, 0).operand, { kind: "parameter", parameter: 0 });
    assert.equal(site(observe(TWIN7_PLAN, { args, labels: ["input"], candidates: ["other"] })), ROOT);
    assert.equal(site(observe(TWIN7_PLAN, { args, labels: ["input"], candidates: ["direct", "other"] })), ROOT);
    // The seventh label: over all 3^7 assignments the hand model and the witness agree.
    let valid = 0;
    for (const a of assignments(TWIN7_LABELS).filter((y) => y.answers.length > 0)) {
      const marks = twinMarks(a.answers);
      const expectValid = a.candidates.every((c) => marks.has(TWIN_OPERAND[c]!));
      const r = observe(TWIN7_PLAN, { args, labels: a.answers, candidates: a.candidates, level: "answer" });
      assert.equal(r.ok, expectValid, `${a.answers} / ${a.candidates}`);
      if (expectValid) valid += 1;
    }
    // By hand: for each nonempty answer set, each other label is neither, or a candidate when it qualifies.
    let product = 0;
    for (let mask = 1; mask < 1 << 7; mask += 1) {
      const answers = TWIN7_LABELS.filter((_, i) => (mask & (1 << i)) !== 0);
      const marks = twinMarks(answers);
      product += TWIN7_LABELS.filter((l) => !answers.includes(l)).reduce((n, l) => n * (marks.has(TWIN_OPERAND[l]!) ? 2 : 1), 1);
    }
    assert.equal(valid, product);
  });
  test("duplicate, overlapping and unknown designations fail at the root before any instruction, even at Answer", () => {
    const args = twinArgs(true, ONE_ROW);
    for (const [labels, candidates] of [
      [["keep"], ["also", "also"]], [["keep"], ["keep"]], [["keep"], ["nope"]], [["keep"], [""]], [["keep", "keep"], []], [["nope"], []], [[], []],
      [["keep"], ["also", "input", "also"]],
    ] as const) {
      for (const level of ["answer", "candidates"] as const) {
        const meter = new ProgramWork();
        const r = observe(TWIN_PLAN, { args, labels, candidates, level, meter });
        assert.equal(site(r), ROOT, `${labels} / ${candidates}`);
        assert.deepEqual([meter.executed, meter.steps, meter.instances], [0, 0, 0]);
      }
    }
  });
  test("an equal result, a shared argument object and an identical instruction confer no demand", () => {
    // copy (g) is identical to f and equal in value; other (t) is the very same object as r.
    const args = twinArgs(true, ONE_ROW);
    assert.equal(site(observe(TWIN_PLAN, { args, labels: ["keep"], candidates: ["copy"] })), ROOT);
    assert.equal(site(observe(TWIN_PLAN, { args, labels: ["keep"], candidates: ["other"] })), ROOT);
  });
});

// ---------------------------------------------------------------------------------------------
// The observed run beside the older entries: the same work, the same results

describe("the old run, no designation and a valid designation", () => {
  test("Twin: the same results, marks, edges and executions; only designations and exposed fields add", () => {
    const args = twinArgs(false, ONE_ROW);
    const old = new ProgramWork();
    const r0 = runProgramContext(TWIN_PLAN, args, ["pass"], null, [], [], [], () => true, old);
    assert.ok(r0.ok);
    for (const [level, candidates] of [["answer", []], ["candidates", []], ["answer", ["keep", "input"]], ["candidates", ["keep", "input"]]] as const) {
      const m = new ProgramWork();
      const r = succeeded(observe(TWIN_PLAN, { args, labels: ["pass"], candidates, level, meter: m }));
      assert.deepEqual(runResults(r.run).map((y) => [y.label, enc(y.value)]), runResults(r0.run).map((y) => [y.label, enc(y.value)]));
      const a = m.toJSON() as Record<string, unknown>;
      const b = old.toJSON() as Record<string, unknown>;
      for (const k of Object.keys(b)) {
        if (k === "designations" || k === "exposedFields" || k === "parameterMarks") continue;
        assert.deepEqual(a[k], b[k], `${level} ${candidates}: ${k}`);
      }
      assert.deepEqual([m.designations, m.exposedFields, m.parameterMarks], [candidates.length, 1 + (level === "candidates" ? candidates.length : 0), 1]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Programs §2 Inspect, observation §§7 and 10

const C1: Cat = { source: "43", revision: "01" };
/** Inspect's catalog column: body(x) as given, pointers(x) as given, each with fresh stipulated evidence. */
function catalog(log: Call[], o: { body?: "supply" | "withhold" | "miss"; pointers?: "supply" | "withhold" } = {}, guard: () => void = () => {}) {
  const s = store();
  const bq = catQ(C1, "body", x);
  if (o.body === "miss") listed(s, bq, EMPTY_H, EMPTY_H, []);
  else listed(s, bq, X_HEADERS, o.body === "withhold" ? null : X_HEADERS, o.body === "withhold" ? [] : [XB]);
  if (o.pointers !== undefined) {
    listed(s, catQ(C1, "pointers", x), X_POINTERS, o.pointers === "withhold" ? null : X_POINTERS, o.pointers === "withhold" ? [] : [XB]);
  }
  const c = column("C", { source: C1.source, revision: C1.revision, boundary: "01" }, s, log);
  const wrap = <F extends (...a: never[]) => unknown>(f: F) => ((...a: never[]) => { guard(); return f(...a); }) as unknown as F;
  return declared({ ...c, pins: wrap(c.pins), lookup: wrap(c.lookup), answer: wrap(c.answer!) });
}
const KX = () => value(qValue([x]));
const X1 = clean(qValue([x]));
const X0 = clean(qValue([]));
const answered = (log: Call[]) => log.filter((c) => c.kind === "answer").map((c) => c.arg);

const INSPECT_PLAN = planOf(INSPECT);
const PIN_INSPECT = sha(INSPECT);

describe("observation §7: asking for more than this run computed", () => {
  const go = (labels: string[], candidates: string[], o: { pointers?: "supply" | "withhold"; log?: Call[]; decisions?: Decision[]; level?: Level } = {}) =>
    observe(INSPECT_PLAN, {
      args: [["keys", KX()]], labels, candidates, level: o.level ?? "candidates",
      table: [catalog(o.log ?? [], { pointers: o.pointers ?? "supply" })], bind: [["catalog", [0]]],
      decide: (d) => (o.decisions?.push(d), true),
    });
  test("present selected: designating marked is invalid-binding at the root before access", () => {
    const log: Call[] = [];
    const decisions: Decision[] = [];
    assert.equal(site(go(["present"], ["marked"], { log, decisions })), ROOT);
    assert.deepEqual(log, []);
    assert.deepEqual(decisions, [{ kind: "execution", path: [], pin: PIN_INSPECT, selection: ["present"], level: "candidates", candidates: ["marked"] }]);
  });
  test("marked selected: present is a candidate, its operand supplies the pointers keys", () => {
    const r = succeeded(go(["marked"], ["present"]));
    assert.deepEqual(fieldsOf(r.observation, "answer"), [["marked", X1]]);
    assert.deepEqual(fieldsOf(r.observation, "candidates"), [["present", X1]]);
    assert.deepEqual(runCandidate(r.run, 0).operand, { kind: "instruction", instruction: 1, label: "rows" });
  });
  test("with the pointers response missing: incomplete at instructions[2], no present list, at either level", () => {
    for (const level of ["answer", "candidates"] as const) {
      const r = go(["marked"], ["present"], { pointers: "withhold", level });
      assert.equal(site(r), "incomplete [[\"instructions\",2]]");
      assert.equal(observationForm(r.observation), "refusal");
      assert.deepEqual(observationRefusal(r.observation), { reason: "incomplete", site: [["instructions", 2]] });
      assert.throws(() => observationFields(r.observation, "answer"), TypeError);
      assert.ok(!("run" in r));
    }
  });
});

describe("observation §10: which results of a call can be named?", () => {
  const parent = (o: { selected?: string[]; twin?: boolean } = {}) => clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
    imports: [imp("inspect", PIN_INSPECT, INSPECT_IFACE)],
    instructions: [
      decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], o.selected ?? ["present", "marked"])),
      ...(o.twin === true ? [decl.ins("d", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present", "marked"]))] : []),
    ],
    outputs: [
      decl.out("queue", I_T, opd("c", "present")), decl.out("flags", I_T, opd("c", "marked")),
      ...(o.twin === true ? [decl.out("twin", I_T, opd("d", "marked"))] : []),
    ],
  }));
  const PARENT = parent();
  const TWINNED = parent({ twin: true });
  const g = graphOf(PARENT, [INSPECT]);
  const g2 = graphOf(TWINNED, [INSPECT]);
  const pin = sha(PARENT);
  const go = (graph: ProgramGraph, candidates: string[], o: { pointers?: "supply" | "withhold"; log?: Call[]; decide?: (d: Decision) => boolean; meter?: ProgramWork; level?: Level } = {}) =>
    observe(graph, {
      args: [["keys", KX()]], labels: ["queue"], candidates, level: o.level ?? "candidates", table: [catalog(o.log ?? [], { pointers: o.pointers ?? "supply" })],
      bind: [["evidence", [0]]], ...(o.decide === undefined ? {} : { decide: o.decide }), ...(o.meter === undefined ? {} : { meter: o.meter }),
    });
  /** The six decisions of the parent, in binding-walk order (3.43): execution, the root slot, the call's arguments, the child's slot and two keys. */
  const DECISIONS = (candidates: string[], level: Level = "candidates"): Decision[] => [
    { kind: "execution", path: [], pin, selection: ["queue"], level, candidates },
    { kind: "slot", path: [], ordinal: 0, columns: [0], parents: null },
    { kind: "argument", path: [], ordinal: 0 },
    { kind: "slot", path: [0], ordinal: 0, columns: [0], parents: null },
    { kind: "key", path: [0], ordinal: 0, slot: 0, columns: [0] },
    { kind: "key", path: [0], ordinal: 2, slot: 0, columns: [0] },
  ];
  test("select queue, designate flags: the parent runs 0 and the child 0–4, as with no designation; flags = {(x)}", () => {
    for (const candidates of [[], ["flags"]]) {
      const log: Call[] = [];
      const seen: Decision[] = [];
      const meter = new ProgramWork();
      const r = succeeded(go(g, candidates, { log, meter, decide: (d) => (seen.push(d), true) }));
      assert.deepEqual(seen, DECISIONS(candidates));
      assert.deepEqual(answered(log), [catQ(C1, "body", x), catQ(C1, "pointers", x)]);
      assert.equal(meter.executed, 6, "the call and the child's five instructions");
      assert.deepEqual(fieldsOf(r.observation, "candidates"), candidates.length === 0 ? [] : [["flags", X1]]);
      // The additional selected port: the call's second port, executed with the call.
      if (candidates.length > 0) {
        const k = runCandidate(r.run, 0);
        assert.deepEqual(k.operand, { kind: "instruction", instruction: 0, label: "marked" });
        const c = runCall(r.run, 0, 0);
        assert.ok(c.executed);
        assert.deepEqual(c.ports.map((p) => p.label), ["present", "marked"]);
        assert.equal(c.ports[1]!.value, k.value);
        // The child ran marks at 4, the producer of its marked port.
        const child = runInstanceInstruction(r.run, c.child, 4);
        assert.ok(child.executed);
        assert.equal(child.value, k.value);
      }
    }
  });
  test("withhold pointers(x): incomplete at 0/2 with or without the designation; the two refusals agree, no flags", () => {
    const refusals = [[], ["flags"]].map((c) => go(g, c, { pointers: "withhold" }));
    for (const r of refusals) assert.equal(site(r), "incomplete [[\"instructions\",0],[\"instructions\",2]]");
    for (const level of ["answer", "candidates"] as const) assert.equal(cmp(refusals[0]!.observation, refusals[1]!.observation, level), "equal");
  });
  test("a call selecting present alone cannot export flags: invalid-program at outputs[1]", () => {
    const c = checkProgram(unhex(parent({ selected: ["present"] })));
    assert.ok(!c.ok);
    assert.deepEqual(c, { ok: false, reason: "invalid-program", site: [["outputs", 1]] });
  });
  test("an identical second call of the same pin confers no demand: designating its marked is invalid-binding at the root", () => {
    const log: Call[] = [];
    const meter = new ProgramWork();
    assert.equal(site(go(g2, ["twin"], { log, meter })), ROOT);
    assert.deepEqual([log, meter.executed, meter.slotDecisions], [[], 0, 0]);
    // The undemanded call stays idle in a valid run, but its sites are still decided.
    const seen: Decision[] = [];
    const r = succeeded(go(g2, ["flags"], { decide: (d) => (seen.push(d), true) }));
    assert.equal(runCall(r.run, 0, 1).executed, false);
    assert.deepEqual(seen.filter((d) => d.path.length > 0 && d.path[0] === 1).map((d) => [d.kind, "ordinal" in d ? d.ordinal : null]), [["slot", 0], ["key", 0], ["key", 2]]);
  });
  test("a denial in the idle call refuses at its site even with a valid designation", () => {
    const log: Call[] = [];
    const r = go(g2, ["flags"], { log, decide: (d) => !(d.kind === "key" && d.path.length === 1 && d.path[0] === 1 && d.ordinal === 2) });
    assert.equal(site(r), "invalid-binding [[\"instructions\",1],[\"instructions\",2]]");
    assert.deepEqual(log, []);
  });
  test("a standalone parent with its import unresolved fails at imports[0] before any decision, whatever the designation", () => {
    const seen: Decision[] = [];
    for (const candidates of [[], ["flags"], ["nope", "nope"]]) {
      const r = observe(planOf(PARENT), {
        args: [["keys", KX()]], labels: ["queue"], candidates, table: [catalog([])], bind: [["evidence", [0]]], decide: (d) => (seen.push(d), true),
      });
      assert.equal(site(r), "invalid-program [[\"imports\",0]]");
      assert.deepEqual(observationRefusal(r.observation), { reason: "invalid-program", site: [["imports", 0]] });
    }
    assert.deepEqual(seen, []);
  });

  // Echo's parent with looked exporting 1.rows.
  const ECHO_PARENT = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
    imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
    instructions: [
      decl.ins("body", I_.read("catalog", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
      decl.ins("c", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("seen", "rows"))], [], ["kept"])),
    ],
    outputs: [decl.out("original", I_T, opd("keys")), decl.out("repeated", I_T, opd("c", "kept")), decl.out("looked", I_T, opd("seen", "rows"))],
  }));
  const ge = graphOf(ECHO_PARENT, [ECHO]);
  const echo = (labels: string[], candidates: string[], body: "miss" | "withhold", log: Call[] = [], level: Level = "candidates") => observe(ge, {
    args: [["keys", KX()]], labels, candidates, level, table: [catalog(log, { body })], bind: [["catalog", [0]]],
  });
  test("Echo: select repeated; looked, original or both are valid; looked is a designated empty relation, keys an argument of the call", () => {
    for (const candidates of [["looked"], ["original"], ["original", "looked"], ["looked", "original"]]) {
      const r = succeeded(echo(["repeated"], candidates, "miss"));
      const expected = [["original", X1], ["looked", X0]].filter(([l]) => candidates.includes(l!));
      assert.deepEqual(fieldsOf(r.observation, "candidates"), expected);
      assert.deepEqual(fieldsOf(r.observation, "answer"), [["repeated", X1]]);
    }
    // The unused argument's producer: seen ran because the call needs all its arguments.
    const r = succeeded(echo(["repeated"], ["looked"], "miss"));
    const k = runCandidate(r.run, 0);
    assert.deepEqual(k.operand, { kind: "instruction", instruction: 1, label: "rows" });
    const c = runCall(r.run, 0, 2);
    assert.ok(c.executed);
    assert.equal(c.arguments[1], k.value, "the call's second argument is the designated value itself");
    const o = succeeded(echo(["repeated"], ["original"], "miss"));
    assert.deepEqual(runCandidate(o.run, 0).operand, { kind: "parameter", parameter: 0 });
  });
  test("Echo: original alone; designating looked or repeated is invalid-binding at the root with no request", () => {
    for (const candidates of [["looked"], ["repeated"], ["looked", "repeated"]]) {
      const log: Call[] = [];
      assert.equal(site(echo(["original"], candidates, "miss", log)), ROOT);
      assert.deepEqual(log, []);
    }
    const log: Call[] = [];
    const r = succeeded(echo(["original"], [], "withhold", log));
    assert.deepEqual([fieldsOf(r.observation, "answer"), log], [[["original", X1]], []]);
  });
  test("Echo: the response withheld; repeated refuses incomplete at instructions[0] with or without a designation", () => {
    const a = echo(["repeated"], [], "withhold");
    const b = echo(["repeated"], ["looked", "original"], "withhold");
    for (const r of [a, b]) assert.equal(site(r), "incomplete [[\"instructions\",0]]");
    assert.equal(cmp(a.observation, b.observation, "candidates"), "equal");
  });
});

// ---------------------------------------------------------------------------------------------
// Observation §1 and the filter cases of result bytes §1

const REF = (c: string) => c.repeat(32);
const KEY = (c: string) => c.repeat(32);
const E_T = { kind: "set", of: { kind: "record", fields: [["act", { kind: "ref" }], ["author", { kind: "key" }], ["link", { kind: "ref" }]] } } as const;
const bytes = (h: string) => ({ kind: "ref" as const, address: unhex(h) });
const eRows = (rows: readonly [string, string, string][]) => {
  const m = makeValue(E_T, rows.map(([link, act, author]) => [["link", bytes(REF(link))], ["act", bytes(REF(act))], ["author", { kind: "key", key: unhex(KEY(author)) }]]));
  assert.ok(m.ok, "a hand E");
  return m.value;
};
const E_TH = ar("0d", ar("0e", ar(ar(tx("act"), "06"), ar(tx("author"), "07"), ar(tx("link"), "06"))));
const KEYS_TH = ar("0d", ar("0e", ar(ar(tx("question"), "06"), ar(tx("verdict"), "00"), ar(tx("witness"), "07"))));
const ACC_TH = ar("0d", ar("0e", ar(ar(tx("question"), "06"), ar(tx("verdict"), "00"))));
const ONE_ACTS = (witness: string) => clean(program({
  params: [decl.param("E", "relation", E_TH)],
  instructions: [
    decl.ins("keys", I_.project(opd("E"), X.record(["question", X.field(X.row, "link")], ["verdict", X.literal("00", "f5")], ["witness", X.field(X.row, witness)]))),
    decl.ins("accepted", I_.project(opd("keys", "rows"), X.record(["question", X.field(X.row, "question")], ["verdict", X.field(X.row, "verdict")]))),
  ],
  outputs: [
    decl.out("accepted", ACC_TH, opd("accepted", "rows")),
    decl.out("keys", witness === "author" ? KEYS_TH : ar("0d", ar("0e", ar(ar(tx("question"), "06"), ar(tx("verdict"), "00"), ar(tx("witness"), "06")))), opd("keys", "rows")),
  ],
}));

describe("observation §1: two acts, one fewer author, at the first two levels", () => {
  const plan = planOf(ONE_ACTS("author"));
  const fork = planOf(ONE_ACTS("act"));
  // z = 01, q = 02, r = 03, s = 04; K = 0a, J = 0b.
  const RUNS: Record<string, [string, string, string][]> = {
    A: [["01", "02", "0a"], ["01", "03", "0b"]],
    B: [["01", "02", "0a"], ["01", "04", "0a"]],
    C: [["01", "02", "0a"]],
    D: [],
  };
  const run = (p: ProgramPlan, k: string) =>
    succeeded(observe(p, { args: [["E", eRows(RUNS[k]!)]], labels: ["accepted"], candidates: ["keys"] })).observation;
  test("A to B, B to C, C to D and B to A: Answer and Candidates as the table", () => {
    const table: [string, string, string, string][] = [["A", "B", "equal", "different"], ["B", "C", "equal", "equal"], ["C", "D", "different", "different"], ["B", "A", "equal", "different"]];
    for (const [a, b, answer, candidates] of table) {
      assert.equal(cmp(run(plan, a), run(plan, b), "answer"), answer, `${a} to ${b} at Answer`);
      assert.equal(cmp(run(plan, a), run(plan, b), "candidates"), candidates, `${a} to ${b} at Candidates`);
      // Projection to Answer agrees with comparison at Answer and leaves the originals intact.
      const pa = projectObservation(run(plan, a));
      assert.equal(cmp(pa, projectObservation(run(plan, b)), "answer"), answer);
      assert.equal(cmp(pa, run(plan, b), "candidates"), "unavailable");
    }
  });
  test("the fork projecting act: A to B differs at Candidates; the fork's triples against the original's differ by type", () => {
    assert.equal(cmp(run(fork, "A"), run(fork, "B"), "answer"), "equal");
    assert.equal(cmp(run(fork, "A"), run(fork, "B"), "candidates"), "different");
    // Same labels, equal answers, keys of a different witness type: different even at C to C.
    assert.equal(cmp(run(fork, "C"), run(plan, "C"), "answer"), "equal");
    assert.equal(cmp(run(fork, "C"), run(plan, "C"), "candidates"), "different");
    assert.equal(cmp(run(fork, "D"), run(plan, "D"), "candidates"), "different", "even with zero rows");
  });
});

const P_PLAN = planOf(PROGRAM_P);
const Q_PLAN = planOf(PROGRAM_Q);
const BOTH_ROWS = standalone(T, ar(ar("f4"), ar("f5")));

describe("result bytes §1: the same result from different programs", () => {
  const parentOf = (pin: string) => clean(program({
    params: [decl.param("r", "relation", T)],
    imports: [imp("p", pin, iface([decl.param("r", "relation", T)], [], [ar(tx("keep"), T)]))],
    instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r"))], [], ["keep"]))],
    outputs: [decl.out("keep", T, opd("c", "keep"))],
  }));
  const PP = graphOf(parentOf(sha(PROGRAM_P)), [PROGRAM_P]);
  const PQ = graphOf(parentOf(sha(PROGRAM_Q)), [PROGRAM_Q]);
  const all = [P_PLAN, Q_PLAN, PP, PQ];
  const ob = (p: ProgramPlan | ProgramGraph, rows: string, level: Level = "candidates") =>
    succeeded(observe(p, { args: [["r", value(rows)]], labels: ["keep"], level })).observation;
  test("empty input: all four agree at Answer and at Candidates with no designation", () => {
    for (const a of all) for (const b of all) {
      assert.equal(cmp(ob(a, NO_ROWS), ob(b, NO_ROWS), "answer"), "equal");
      assert.equal(cmp(ob(a, NO_ROWS), ob(b, NO_ROWS), "candidates"), "equal");
    }
  });
  test("both Boolean rows: P and its parent return the true row; Q differs", () => {
    assert.deepEqual(fieldsOf(ob(P_PLAN, BOTH_ROWS), "answer"), [["keep", clean(ONE_ROW)]]);
    assert.equal(cmp(ob(P_PLAN, BOTH_ROWS), ob(PP, BOTH_ROWS), "candidates"), "equal");
    assert.equal(cmp(ob(P_PLAN, BOTH_ROWS), ob(Q_PLAN, BOTH_ROWS), "answer"), "different");
    assert.deepEqual(fieldsOf(ob(Q_PLAN, BOTH_ROWS), "answer"), [["keep", clean(FALSE_ROW)]]);
  });
  test("an empty candidate record is not a designated empty relation; projection gives the Answer exactly", () => {
    const empty = ob(P_PLAN, NO_ROWS);
    assert.deepEqual([observationForm(empty), observationFields(empty, "candidates")], ["candidates", 0]);
    // Twin answering keep and designating input on empty rows: the same answer, one candidate field of the same type.
    const twin = succeeded(observe(TWIN_PLAN, { args: twinArgs(true, NO_ROWS), labels: ["keep"], candidates: ["input"] })).observation;
    assert.equal(cmp(empty, twin, "answer"), "equal");
    assert.equal(cmp(empty, twin, "candidates"), "different");
    assert.equal(cmp(projectObservation(empty), projectObservation(twin), "answer"), "equal");
    // Projection cannot be undone and the original is unchanged.
    const projected = projectObservation(twin);
    assert.equal(observationForm(projected), "answer");
    assert.throws(() => observationFields(projected, "candidates"), TypeError);
    assert.equal(cmp(projected, twin, "candidates"), "unavailable");
    assert.deepEqual(fieldsOf(twin, "candidates"), [["input", clean(NO_ROWS)]]);
    assert.equal(projectObservation(projected), projected);
  });
});

// ---------------------------------------------------------------------------------------------
// Comparison: availability, refusals, labels, schemas, values and records

/** A program exposing each label directly from its own relation parameter of type ty: answers only. */
const direct = (labels: readonly string[], ty: string = T) => clean(program({
  params: labels.map((l) => decl.param(`p_${l}`, "relation", ty)),
  outputs: labels.map((l) => decl.out(l, ty, opd(`p_${l}`))),
}));
/**
 * Sink takes g of type T and one parameter of type ty per label, and exports g as first. Gated
 * calls it with every parameter, so selecting gate demands every parameter and any label then
 * qualifies as a candidate (09 §5: a demanded call demands all its argument producers).
 */
const sink = (n: number, ty: string) => clean(program({
  params: [decl.param("a", "relation", T), ...Array.from({ length: n }, (_, i) => decl.param(`b${i}`, "relation", ty))],
  outputs: [decl.out("first", T, opd("a"))],
}));
const gated = (labels: readonly string[], ty: string = T): ProgramGraph => {
  const child = sink(labels.length, ty);
  const params = [decl.param("g", "relation", T), ...labels.map((l) => decl.param(`p_${l}`, "relation", ty))];
  const childParams = [decl.param("a", "relation", T), ...labels.map((_, i) => decl.param(`b${i}`, "relation", ty))];
  const parent = clean(program({
    params,
    imports: [imp("sink", sha(child), iface(childParams, [], [ar(tx("first"), T)]))],
    instructions: [decl.ins("c", call("sink", [arg("a", "relation", opd("g")), ...labels.map((l, i) => arg(`b${i}`, "relation", opd(`p_${l}`)))], [], ["first"]))],
    outputs: [decl.out("gate", T, opd("c", "first")), ...labels.map((l) => decl.out(l, ty, opd(`p_${l}`)))],
  }));
  return graphOf(parent, [child]);
};
const T2 = ar("0d", ar("0e", ar(ar(tx("ok"), "02"))));

describe("compare at an explicit level", () => {
  /** gate and the answers selected, the candidates designated, over Gated with the labels in decl2 order. */
  const a = (labels: string[], rows: Record<string, string>, candidates: string[] = [], level: Level = "candidates", ty: string = T, decl2?: string[]) => {
    const all = decl2 ?? [...labels, ...candidates];
    return succeeded(observe(gated(all, ty), {
      args: [["g", value(NO_ROWS)], ...all.map((l) => [`p_${l}`, value(rows[l] ?? (ty === T ? NO_ROWS : standalone(ty, ar())))] as [string, Value])],
      labels: ["gate", ...labels], candidates, level,
    })).observation;
  };
  test("unavailable: a missing side, an Answer at Candidates, checked before refusals", () => {
    const ans = a(["k"], { k: ONE_ROW }, [], "answer");
    const full = a(["k"], { k: ONE_ROW });
    const refused = observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["nope"] }).observation;
    const meter = new ObservationWork();
    assert.equal(cmp(null, null, "answer", meter), "unavailable");
    assert.equal(compareObservations(undefined, full, "answer", meter), "unavailable");
    assert.equal(cmp(full, null, "candidates", meter), "unavailable");
    assert.equal(cmp(ans, full, "candidates", meter), "unavailable");
    assert.equal(cmp(refused, ans, "candidates", meter), "unavailable", "not different: the Answer is below the level");
    assert.equal(cmp(ans, refused, "candidates", meter), "unavailable");
    assert.equal(cmp(refused, null, "answer", meter), "unavailable");
    assert.deepEqual([meter.comparisons, meter.unavailable, meter.fieldPairs, meter.siteSteps], [7, 7, 0, 0]);
    // Available: an Answer at Answer, a Candidates observation at either level, a refusal at either level.
    assert.equal(cmp(ans, full, "answer"), "equal");
    assert.equal(cmp(refused, full, "answer"), "different");
    assert.equal(cmp(refused, full, "candidates"), "different");
  });
  test("a success with zero answer rows is not a refusal and not unavailable", () => {
    const zero = a(["k"], { k: NO_ROWS });
    const refused = observe(TWIN_PLAN, { args: twinArgs(true, NO_ROWS), labels: ["keep"], candidates: ["copy"] }).observation;
    assert.deepEqual(fieldsOf(zero, "answer"), [["gate", clean(NO_ROWS)], ["k", clean(NO_ROWS)]]);
    for (const level of ["answer", "candidates"] as const) assert.equal(cmp(zero, refused, level), "different");
  });
  test("labels: only a label changes; which record holds a field; the answer inside Candidates; a candidate", () => {
    const base = a(["k"], { k: ONE_ROW, j: ONE_ROW }, ["j"]);
    assert.equal(cmp(base, a(["k"], { k: ONE_ROW, i: ONE_ROW }, ["i"]), "answer"), "equal");
    assert.equal(cmp(base, a(["k"], { k: ONE_ROW, i: ONE_ROW }, ["i"]), "candidates"), "different", "only a candidate label");
    assert.equal(cmp(base, a(["m"], { m: ONE_ROW, j: ONE_ROW }, ["j"]), "answer"), "different", "only an answer label");
    // The same two fields, held in swapped records.
    const swapped = a(["j"], { k: ONE_ROW, j: ONE_ROW }, ["k"], "candidates", T, ["k", "j"]);
    assert.equal(cmp(base, swapped, "candidates"), "different");
    assert.equal(cmp(base, swapped, "answer"), "different");
    // The answer inside Candidates: equal candidates, different answers.
    assert.equal(cmp(base, a(["k"], { k: NO_ROWS, j: ONE_ROW }, ["j"]), "candidates"), "different");
    // A candidate: equal answers, a different candidate value.
    const other = a(["k"], { k: ONE_ROW, j: FALSE_ROW }, ["j"]);
    assert.deepEqual([cmp(base, other, "answer"), cmp(base, other, "candidates")], ["equal", "different"]);
    // An extra candidate on one side.
    const more = a(["k"], { k: ONE_ROW, j: ONE_ROW, i: NO_ROWS }, ["j", "i"]);
    assert.deepEqual([cmp(base, more, "answer"), cmp(base, more, "candidates"), cmp(more, base, "candidates")], ["equal", "different", "different"]);
    // An extra answer on the right only.
    assert.equal(cmp(a(["k"], { k: ONE_ROW }), a(["k", "j"], { k: ONE_ROW, j: ONE_ROW }), "answer"), "different");
    assert.equal(cmp(a(["k", "j"], { k: ONE_ROW, j: ONE_ROW }), a(["k"], { k: ONE_ROW }), "answer"), "different");
  });
  test("schemas: an empty relation of another type differs; only a value; equal values equal", () => {
    assert.equal(cmp(a(["k"], { k: NO_ROWS }), a(["k"], { k: standalone(T2, ar()) }, [], "candidates", T2), "answer"), "different");
    const meter = new ObservationWork();
    assert.equal(cmp(a(["k"], {}, ["j"]), a(["k"], {}, ["j"], "candidates", T2), "candidates", meter), "different");
    assert.ok(meter.value.typeChecks > 0, "the type is checked before any value");
    assert.equal(meter.value.comparisons, 1, "gate's one comparison; none for the differently typed candidate");
    assert.equal(cmp(a(["k"], { k: ONE_ROW }), a(["k"], { k: FALSE_ROW }), "answer"), "different");
    assert.equal(cmp(a(["k"], { k: ONE_ROW }), a(["k"], { k: ONE_ROW }), "candidates"), "equal");
  });
  test("declaration order, caller order, sharing and program identity take no part", () => {
    const rows = { k: ONE_ROW, j: NO_ROWS, i: FALSE_ROW, h: ONE_ROW };
    const left = a(["k", "j"], rows, ["i", "h"], "candidates", T, ["k", "j", "i", "h"]);
    const right = succeeded(observe(gated(["h", "i", "j", "k"]), {
      args: [...(["k", "h", "j", "i"] as const).map((l) => [`p_${l}`, value(rows[l])] as [string, Value]), ["g", value(NO_ROWS)]],
      labels: ["j", "gate", "k"], candidates: ["h", "i"],
    })).observation;
    assert.deepEqual([labelsOf(left, "answer"), labelsOf(right, "answer")], [["gate", "k", "j"], ["gate", "j", "k"]]);
    assert.equal(cmp(left, right, "candidates"), "equal");
    assert.equal(cmp(right, left, "candidates"), "equal");
    // Twin's shared value against separate equal values.
    const shared = succeeded(observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["keep", "input"], candidates: ["also"] })).observation;
    const separate = succeeded(observe(TWIN_PLAN, { args: twinArgs(false, ONE_ROW), labels: ["input", "keep"], candidates: ["also"] })).observation;
    assert.equal(cmp(shared, separate, "candidates"), "equal");
  });
  test("nested values and equal Numbers supplied as canonical bytes and as reordered object input", () => {
    const NT = { kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }], ["tags", { kind: "list", of: { kind: "text" } }], ["o", { kind: "option", of: { kind: "record", fields: [["z", { kind: "bool" }]] } }]] } } as const;
    const NTH = ar("0d", ar("0e", ar(ar(tx("n"), "01"), ar(tx("o"), ar("0b", ar("0e", ar(ar(tx("z"), "00"))))), ar(tx("tags"), ar("0c", "02")))));
    const half = { kind: "number", numerator: -(2n ** 70n), denominator: 3n };
    const byObject = (order: "forward" | "reverse") => {
      const rows = [
        [["n", half], ["tags", [{ kind: "text", value: "a" }, { kind: "text", value: "b" }]], ["o", { kind: "some", value: [["z", { kind: "bool", value: true }]] }]],
        [["n", { kind: "number", numerator: 1n, denominator: 1n }], ["tags", []], ["o", { kind: "none" }]],
      ];
      const m = makeValue(NT, order === "forward" ? rows : rows.map((r) => r.slice().reverse()).reverse());
      assert.ok(m.ok);
      return m.value;
    };
    const plan = planOf(direct(["v"], NTH));
    const ob = (v: Value) => succeeded(observe(plan, { args: [["p_v", v]], labels: ["v"] })).observation;
    const canonical = value(standalone(NTH, hex(encodeValue(byObject("forward")).bytes).slice(standalone(NTH, "").length)));
    const meter = new ObservationWork();
    assert.equal(cmp(ob(byObject("forward")), ob(byObject("reverse")), "candidates", meter), "equal");
    assert.equal(cmp(ob(canonical), ob(byObject("reverse")), "candidates", meter), "equal");
    assert.ok(meter.value.widths > 0 && meter.value.components > 0 && meter.value.octets > 0, "typed work is shown on the ValueWork");
    const changed = makeValue(NT, [[["n", { kind: "number", numerator: -(2n ** 70n) - 1n, denominator: 3n }], ["tags", []], ["o", { kind: "none" }]]]);
    assert.ok(changed.ok);
    assert.equal(cmp(ob(byObject("forward")), ob(changed.value), "answer"), "different");
  });
  test("each matched pair once, each label counted even when two labels share one value; stop at the first difference", () => {
    // keep and also share the one result of f; input is r itself.
    const one = succeeded(observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["keep", "input"], candidates: ["also"] })).observation;
    const two = succeeded(observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["keep", "input"], candidates: ["also"] })).observation;
    const meter = new ObservationWork();
    assert.equal(cmp(one, two, "candidates", meter), "equal");
    assert.deepEqual([meter.labels, meter.fieldPairs, meter.value.comparisons], [3, 3, 3]);
    const m2 = new ObservationWork();
    assert.equal(cmp(one, one, "candidates", m2), "equal");
    assert.deepEqual([m2.labels, m2.fieldPairs, m2.value.comparisons], [3, 3, 3], "even an observation against itself");
    // Stop at the first difference: keep differs, nothing after it is compared.
    const k = succeeded(observe(planOf(direct(["a", "b", "c"])), { args: [["p_a", value(ONE_ROW)], ["p_b", value(ONE_ROW)], ["p_c", value(ONE_ROW)]], labels: ["a", "b", "c"] })).observation;
    const l = succeeded(observe(planOf(direct(["a", "b", "c"])), { args: [["p_a", value(FALSE_ROW)], ["p_b", value(ONE_ROW)], ["p_c", value(ONE_ROW)]], labels: ["a", "b", "c"] })).observation;
    const m3 = new ObservationWork();
    assert.equal(cmp(k, l, "answer", m3), "different");
    assert.deepEqual([m3.labels, m3.fieldPairs], [3, 1]);
  });
  test("64 fields sharing one value across both records: 64 pairs, each compared once", () => {
    const labels = Array.from({ length: 64 }, (_, i) => `o${String(i).padStart(2, "0")}`);
    const WIDE = clean(program({ params: [decl.param("r", "relation", T)], outputs: labels.map((l) => decl.out(l, T, opd("r"))) }));
    const plan = planOf(WIDE);
    const ob = (rows: string) => {
      const meter = new ProgramWork();
      const r = succeeded(observe(plan, { args: [["r", value(rows)]], labels: labels.slice(0, 32), candidates: labels.slice(32).reverse(), meter }));
      assert.deepEqual([meter.designations, meter.exposedFields, meter.parameterMarks, meter.marked], [32, 64, 1, 0]);
      return r.observation;
    };
    const meter = new ObservationWork();
    assert.equal(cmp(ob(ONE_ROW), ob(ONE_ROW), "candidates", meter), "equal");
    assert.deepEqual([meter.labels, meter.fieldPairs, meter.value.comparisons], [64, 64, 64]);
    const at = new ObservationWork();
    assert.equal(cmp(ob(ONE_ROW), ob(ONE_ROW), "answer", at), "equal");
    assert.deepEqual([at.labels, at.fieldPairs], [32, 32]);
  });
  test("refusals agree exactly on reason and full site", () => {
    // Twin: invalid-binding at the root twice; an incomplete refusal elsewhere differs.
    const rootA = observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["nope"] }).observation;
    const rootB = observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["keep"], candidates: ["copy"] }).observation;
    const meter = new ObservationWork();
    assert.equal(cmp(rootA, rootB, "candidates", meter), "equal");
    assert.equal(meter.siteSteps, 0);
    const param = observe(TWIN_PLAN, { args: [["r", value(ONE_ROW)]], labels: ["keep"] });
    assert.equal(site(param), "invalid-binding [[\"parameters\",1]]");
    assert.equal(cmp(rootA, param.observation, "answer"), "different");
    const param0 = observe(TWIN_PLAN, { args: [["t", value(ONE_ROW)]], labels: ["keep"] });
    assert.equal(site(param0), "invalid-binding [[\"parameters\",0]]");
    const m2 = new ObservationWork();
    assert.equal(cmp(param.observation, param0.observation, "answer", m2), "different", "the same section, another ordinal");
    assert.equal(m2.siteSteps, 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Host inputs, decisions, faults, handles, positions, copies, meters and limits

describe("host inputs and the execution decision", () => {
  const args = () => twinArgs(true, ONE_ROW);
  test("the execution decision carries the level and both lists in caller order, duplicates and unknowns included; deeply frozen", () => {
    const seen: Decision[] = [];
    const selection = ["pass", "nope", "pass"];
    const candidates = ["input", "zzz", "input", ""];
    const r = observe(TWIN_PLAN, { args: args(), labels: selection, candidates, level: "answer", decide: (d) => (seen.push(d), true) });
    assert.equal(site(r), ROOT);
    assert.deepEqual(seen, [{ kind: "execution", path: [], pin: sha(TWIN), selection, level: "answer", candidates }]);
    const d = seen[0]!;
    assert.ok(Object.isFrozen(d) && Object.isFrozen(d.path) && Object.isFrozen(d.selection));
    assert.ok(d.kind === "execution" && Object.isFrozen(d.candidates));
    // The older context entry asks without them.
    const old: Decision[] = [];
    runProgramContext(TWIN_PLAN, args(), ["keep"], null, [], [], [], (x2) => (old.push(x2), true));
    assert.deepEqual(old, [{ kind: "execution", path: [], pin: sha(TWIN), selection: ["keep"] }]);
    assert.ok(!("level" in old[0]!) && !("candidates" in old[0]!));
  });
  test("execution first: a denial wins over a bad designation and walks nothing; designations precede parameter faults", () => {
    const meter = new ProgramWork();
    const seen: Decision[] = [];
    const r = observe(TWIN_PLAN, { args: [], labels: ["keep"], candidates: ["copy"], decide: (d) => (seen.push(d), false), meter });
    assert.equal(site(r), ROOT);
    assert.deepEqual([seen.length, meter.marked, meter.edges, meter.parameterMarks], [1, 0, 0, 0]);
    // A missing argument and an undemanded candidate: the root fault wins.
    assert.equal(site(observe(TWIN_PLAN, { args: [], labels: ["keep"], candidates: ["copy"] })), ROOT);
    // A valid designation and a missing argument: the parameter.
    assert.equal(site(observe(TWIN_PLAN, { args: [["t", value(ONE_ROW)]], labels: ["keep"], candidates: ["input"] })), "invalid-binding [[\"parameters\",0]]");
    // A slotted root: a bad designation precedes a missing slot, and no slot or key decision follows.
    const seen2: Decision[] = [];
    const r2 = observe(INSPECT_PLAN, { args: [["keys", KX()]], labels: ["present"], candidates: ["marked"], table: [catalog([])], bind: [], decide: (d) => (seen2.push(d), true) });
    assert.equal(site(r2), ROOT);
    assert.equal(seen2.length, 1);
    assert.equal(site(observe(INSPECT_PLAN, { args: [["keys", KX()]], labels: ["marked"], candidates: ["present"], table: [catalog([])], bind: [] })), "invalid-binding [[\"slots\",0]]");
  });
  test("malformed lists, non-string entries, holes, inherited entries and unknown levels throw TypeError before any decision", () => {
    let asked = 0;
    const decide = () => (asked += 1, true);
    const run = (candidates: unknown, ...rest: unknown[]) =>
      runObservedWith(TWIN_PLAN, args(), ["keep"], candidates, rest.length === 0 ? "candidates" : rest[0], null, [], [], [], decide, new ProgramWork(), PROGRAM_LIMITS);
    // eslint-disable-next-line no-sparse-arrays
    const holey = ["also", , "input"];
    const sub: string[] = [];
    sub.length = 1;
    Object.setPrototypeOf(sub, Object.assign(Object.create(Array.prototype), { 0: "also" }));
    for (const bad of [null, undefined, "also", { 0: "also", length: 1 }, [1], [null], [["also"]], holey, sub, new Set(["also"])]) {
      assert.throws(() => run(bad), TypeError, String(bad));
    }
    for (const level of [undefined, null, "Answer", "", 1, "candidate", ["answer"]]) assert.throws(() => run([], level), TypeError, String(level));
    for (const level of ["basis", "replay"]) assert.throws(() => run([], level), Unimplemented, level);
    // A malformed list wins over a known stop: the list is read with the selection, then the level.
    assert.throws(() => run([1], "basis"), TypeError);
    assert.equal(asked, 0);
  });
  test("128 designations fit and fault as repeats at the root; 129 throw ExecutionLimit before any entry is read", () => {
    const meter = new ProgramWork();
    assert.equal(site(observe(TWIN_PLAN, { args: args(), labels: ["keep"], candidates: Array(128).fill("also"), meter })), ROOT);
    assert.equal(meter.designations, 128);
    const armed = new Array(129);
    for (let i = 0; i < 129; i += 1) Object.defineProperty(armed, i, { get() { throw new Error("an entry was read"); }, enumerable: true });
    let asked = 0;
    const m2 = new ProgramWork();
    assert.throws(() => observe(TWIN_PLAN, { args: args(), labels: ["keep"], candidates: armed, decide: () => (asked += 1, true), meter: m2 }), ExecutionLimit);
    assert.deepEqual([asked, m2.designations], [0, 0]);
    // The candidate allowance is separate from the selection's: 128 selected labels and 128 candidates.
    const lim = lowered({ ...PROGRAM_LIMITS, candidates: 2 });
    const go2 = (candidates: string[]) => runObservedWith(TWIN_PLAN, args(), ["keep"], candidates, "candidates", null, [], [], [], () => true, new ProgramWork(), lim);
    assert.ok(go2(["also", "input"]).ok);
    assert.throws(() => go2(["also", "input", "also"]), ExecutionLimit);
  });
  test("inputs changed during the decision change nothing; getters on the lists run once per entry", () => {
    const selection = ["keep"];
    const candidates = ["also"];
    let reads = 0;
    Object.defineProperty(candidates, 0, { get() { reads += 1; return "also"; }, enumerable: true });
    const r = succeeded(observe(TWIN_PLAN, {
      args: args(), labels: selection, candidates,
      decide: () => { selection[0] = "copy"; candidates.length = 0; candidates.push("copy"); return true; },
    }));
    assert.equal(reads, 1);
    assert.deepEqual([labelsOf(r.observation, "answer"), labelsOf(r.observation, "candidates")], [["keep"], ["also"]]);
    const d = runDecision(r.run, 0);
    assert.deepEqual(d, { kind: "execution", path: [], pin: sha(TWIN), selection: ["keep"], level: "candidates", candidates: ["also"] });
    // A fresh copy each time.
    assert.ok(d.kind === "execution");
    (d.candidates as string[]).push("x");
    assert.deepEqual(runDecision(r.run, 0), { kind: "execution", path: [], pin: sha(TWIN), selection: ["keep"], level: "candidates", candidates: ["also"] });
    assert.equal(runDecisions(r.run), 1);
  });
  test("a malformed reply throws TypeError; a host exception propagates; no observation either way", () => {
    assert.throws(() => observe(TWIN_PLAN, { args: args(), labels: ["keep"], candidates: ["also"], decide: () => 1 as never }), TypeError);
    const boom = new Error("host");
    assert.throws(() => observe(TWIN_PLAN, { args: args(), labels: ["keep"], decide: () => { throw boom; } }), (e) => e === boom);
  });
});

describe("handles, positions and copies", () => {
  const ok = () => succeeded(observe(TWIN_PLAN, { args: twinArgs(true, ONE_ROW), labels: ["keep"], candidates: ["input"] }));
  test("internal entry points cannot mint observations by projecting supplied fields or release a mutable index", () => {
    const { observation } = ok();
    // The comparison index must stay private even on the internal module. A frozen Map can still be cleared.
    assert.equal("observationState" in internal, false);
    assert.equal("projectState" in internal, false);
    const fake = { form: "candidates", answer: { fields: [], index: new Map() } };
    assert.throws(() => projectObservation(fake as never), TypeError);
    assert.throws(() => internal.sealSuccess(Symbol("program execution"), [], null), TypeError);
    assert.throws(() => internal.sealRefusal(null, "invalid-binding", []), TypeError);
    const projected = projectObservation(observation);
    assert.equal(cmp(observation, projected, "answer"), "equal");
    assert.equal(cmp(observation, projected, "candidates"), "unavailable");
  });
  test("the comparison meter requires a genuine nested value meter", () => {
    assert.throws(() => new ObservationWork(new Proxy(new ValueWork(), {})), TypeError);
    assert.throws(() => new ObservationWork(Object.create(ValueWork.prototype)), TypeError);
  });
  test("forged, proxied and imitated observations and meters are refused", () => {
    const r = ok();
    const imitation = { ok: false, reason: "invalid-binding", site: [] };
    for (const fake of [imitation, { ...r }, r, Object.create(Observation.prototype), new Proxy(r.observation, {}), {}]) {
      assert.throws(() => compareObservations(fake as never, r.observation, "answer"), TypeError);
      assert.throws(() => compareObservations(r.observation, fake as never, "answer"), TypeError);
      assert.throws(() => observationForm(fake as never), TypeError);
      assert.throws(() => projectObservation(fake as never), TypeError);
    }
    assert.ok(isObservation(r.observation) && !isObservation(imitation));
    assert.throws(() => new (Observation as unknown as new (...a: unknown[]) => unknown)(Symbol("observation"), {}), TypeError);
    for (const m of [{}, new ProgramWork(), new ValueWork(), new Proxy(new ObservationWork(), {})]) {
      assert.throws(() => compareObservations(r.observation, r.observation, "answer", m as never), TypeError);
    }
    assert.throws(() => new ObservationWork({} as never), TypeError);
    // A run from an older entry keeps no level or designations.
    const old = runProgramContext(TWIN_PLAN, twinArgs(true, ONE_ROW), ["keep"], null, [], [], [], () => true);
    assert.ok(old.ok);
    assert.throws(() => runObserved(old.run), TypeError);
    assert.throws(() => runCandidate(old.run, 0), TypeError);
    // The level of a comparison is checked like the run's.
    assert.throws(() => compareObservations(r.observation, r.observation, "basis" as never), Unimplemented);
    assert.throws(() => compareObservations(r.observation, r.observation, "replay" as never), Unimplemented);
    assert.throws(() => compareObservations(r.observation, r.observation, "Answer" as never), TypeError);
    assert.throws(() => compareObservations(null, null, "nope" as never), TypeError);
  });
  test("bad positions throw RangeError; inspections are fresh copies; a refusal exposes no fields", () => {
    const r = ok();
    for (const i of [-1, 1, 1.5, NaN, "0" as never]) {
      assert.throws(() => observationField(r.observation, "answer", i), RangeError);
      assert.throws(() => runCandidate(r.run, i), RangeError);
    }
    assert.throws(() => observationField(r.observation, "other" as never, 0), TypeError);
    const labels = observationLabels(r.observation, "answer");
    labels.push("x");
    assert.deepEqual(observationLabels(r.observation, "answer"), ["keep"]);
    const o = runObserved(r.run);
    o.answer.push("x");
    o.candidates.length = 0;
    assert.deepEqual(runObserved(r.run), { level: "candidates", answer: ["keep"], candidates: ["input"] });
    const c = runCandidate(r.run, 0);
    (c.operand as { parameter: number }).parameter = 9;
    assert.deepEqual(runCandidate(r.run, 0).operand, { kind: "parameter", parameter: 0 });
    const refused = observe(INSPECT_PLAN, {
      args: [["keys", KX()]], labels: ["marked"], candidates: ["present"], table: [catalog([], { pointers: "withhold" })], bind: [["catalog", [0]]],
    }).observation;
    const site1 = observationRefusal(refused);
    (site1.site as unknown as unknown[][])[0]![1] = 99;
    (site1.site as unknown as unknown[]).push(["slots", 0]);
    assert.deepEqual(observationRefusal(refused), { reason: "incomplete", site: [["instructions", 2]] });
    assert.throws(() => observationRefusal(r.observation), TypeError);
    for (const rec of ["answer", "candidates"] as const) {
      assert.throws(() => observationFields(refused, rec), TypeError);
      assert.throws(() => observationLabels(refused, rec), TypeError);
    }
    assert.equal(projectObservation(refused), refused);
    // An observation exposes no run, pin, ordinals or arguments.
    assert.deepEqual(Object.keys(r.observation), []);
    assert.deepEqual(Object.getOwnPropertyNames(observationField(r.observation, "candidates", 0)).sort(), ["label", "value"]);
  });
  test("inspection, projection and comparison call no route and no decision", () => {
    let armed = false;
    const guard = () => { if (armed) throw new Error("armed"); };
    const r = succeeded(observe(INSPECT_PLAN, {
      args: [["keys", KX()]], labels: ["marked"], candidates: ["present"], table: [catalog([], { pointers: "supply" }, guard)], bind: [["catalog", [0]]],
      decide: () => { guard(); return true; },
    }));
    armed = true;
    const p = projectObservation(r.observation);
    assert.equal(cmp(r.observation, p, "answer"), "equal");
    assert.deepEqual(fieldsOf(r.observation, "candidates"), [["present", X1]]);
    assert.deepEqual(runObserved(r.run).candidates, ["present"]);
    assert.equal(enc(runCandidate(r.run, 0).value), X1);
  });
});

describe("meters and limits", () => {
  test("one ProgramWork across successive and nested observed runs; allowances stay local per call", () => {
    const meter = new ProgramWork();
    const lim = lowered({ ...PROGRAM_LIMITS, candidates: 2 });
    const args = twinArgs(true, ONE_ROW);
    let inner: ObservedResult | null = null;
    const outer = runObservedWith(TWIN_PLAN, args, ["keep"], ["also", "input"], "candidates", null, [], [], [], () => {
      inner = runObservedWith(TWIN_PLAN, args, ["pass"], ["keep", "also"], "candidates", null, [], [], [], () => true, meter, lim);
      return true;
    }, meter, lim);
    assert.ok(outer.ok && inner !== null && (inner as ObservedResult).ok);
    assert.deepEqual([meter.runs, meter.designations, meter.exposedFields, meter.executionDecisions], [2, 4, 6, 2]);
    const again = runObservedWith(TWIN_PLAN, args, ["keep"], ["also", "input"], "candidates", null, [], [], [], () => true, meter, lim);
    assert.ok(again.ok);
    // One ObservationWork across successive and nested comparisons.
    const om = new ObservationWork();
    assert.equal(cmp(outer.observation, again.observation, "candidates", om), "equal");
    const nested = runObservedWith(TWIN_PLAN, args, ["keep"], [], "answer", null, [], [], [], () => {
      assert.equal(cmp(outer.observation, again.observation, "answer", om), "equal");
      return true;
    }, meter, lim);
    assert.ok(nested.ok);
    assert.deepEqual([om.comparisons, om.fieldPairs], [2, 4]);
  });
  test("tight execution limits: a designation adds no key work or result materialization", () => {
    // pass runs f (1 operand row) then h (1 operand row): 2 rows. The same limit fits with or without candidates.
    const args = twinArgs(true, ONE_ROW);
    for (const [limit, fits] of [[2, true], [1, false]] as const) {
      const lim = lowered({ ...PROGRAM_LIMITS, operandRows: limit });
      for (const candidates of [[], ["keep", "also", "input"]]) {
        const go2 = () => runObservedWith(TWIN_PLAN, args, ["pass"], candidates, "candidates", null, [], [], [], () => true, new ProgramWork(), lim);
        if (fits) assert.ok(go2().ok);
        else assert.throws(go2, ExecutionLimit);
      }
    }
    // A read: Inspect's marked with present designated asks exactly the two questions of marked alone.
    for (const candidates of [[], ["present"]]) {
      const log: Call[] = [];
      const meter = new ProgramWork();
      succeeded(observe(INSPECT_PLAN, { args: [["keys", KX()]], labels: ["marked"], candidates, table: [catalog(log, { pointers: "supply" })], bind: [["catalog", [0]]], meter }));
      assert.deepEqual(answered(log), [catQ(C1, "body", x), catQ(C1, "pointers", x)]);
      assert.deepEqual([meter.steps, meter.executed, meter.widths, meter.resultRows], [2, 5, 2, 1]);
    }
  });
});
