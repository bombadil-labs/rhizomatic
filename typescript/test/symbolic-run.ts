// The cases of ./symbolic-fixture.ts through the public entry points, inside the child of
// ./symbolic.test.ts. Imported only after ./symbolic-child.ts has redirected the two edges.
//
// Checks go from what every witness must agree on to what only this one promises: the outcome of
// each run at once, then its sealed observation and exact item, then the diagnostic and decision,
// and last the TypeScript plan. A fault in the outcome is therefore never reported as a callback count.

import assert from "node:assert/strict";
import { basisBytes } from "../src/basis.ts";
import { CallWork, runCalls, traceEntries, traceEntry, traceInstance, traceRoot, type CallTrace } from "../src/calls.ts";
import {
  compareObservations, observationField, observationFields, observationForm, observationLabels, observationRefusal, projectObservation, type Observation,
} from "../src/observation.ts";
import { ProduceWork, runBasis } from "../src/produce.ts";
import type { Decision, ObservedResult, ProgramWork } from "../src/program.ts";
import { replayItemBytes } from "../src/replay.ts";
import {
  decodeResult, encodeObservation, projectResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength, resultRefusal,
  type PortableResult,
} from "../src/result.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot, RetainWork, runReplay } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { oneInputs } from "./export-fixture.ts";
import { batchesOf, callsOf, labOf, type Call, type Lab } from "./handoff-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { PIN } from "./publication-fixture.ts";
import { during, Experiment, hexOf } from "./symbolic-experiment.ts";
import {
  ANSWER, BASIS, BATCHES, CANDIDATES, COLUMN, digestOf, EVALUATION, GRID, INVOCATION, itemOf, LEVELS, nameOf, PAIR, planOf, REF, REPLAY,
  type Case, type Level, type Refusal, type Totals,
} from "./symbolic-fixture.ts";

const measured = (b: Uint8Array) => [b.length, digestOf(b)];
const wide = (r: Refusal) => ({ reason: r.reason, site: r.site.map(([s, k]) => [s, BigInt(k)]) });

/** What each entry point returned, apart from the outcome they share. */
type Beside =
  | { readonly entry: "calls"; readonly keys: string[]; readonly diagnostic: CallTrace | null }
  | { readonly entry: "basis"; readonly keys: string[]; readonly basis: unknown; readonly links: unknown; readonly bytes: Uint8Array | null }
  | {
    readonly entry: "replay"; readonly keys: string[]; readonly basis: unknown; readonly links: unknown; readonly record: unknown;
    readonly items: readonly Uint8Array[] | null;
  };
interface Ran {
  readonly c: Case;
  readonly level: Level;
  readonly lab: Lab;
  readonly outcome: ObservedResult;
  readonly beside: Beside;
  readonly log: readonly Call[];
  readonly seen: readonly Decision[];
  readonly program: ProgramWork;
  readonly x: Experiment;
}

/** One fresh run. Its outcome is compared with the hand answer before anything else happens. */
function run(c: Case, level: Level): Ran {
  const lab = labOf("withdraw", { withhold: c.withheld === null ? [] : [c.withheld] });
  const o = oneInputs(lab);
  const x = new Experiment(c);
  const log: Call[] = [];
  const seen: Decision[] = [];
  let closed = false;
  // Every route logs as it is called, so a call after the run throws inside it.
  const push = log.push.bind(log);
  Object.defineProperty(log, "push", { value: (...calls: Call[]) => { assert.equal(closed, false, "no callback after the run"); return push(...calls); } });
  const decide = (d: Decision) => {
    assert.equal(closed, false, "no decision after the run");
    seen.push(d);
    return true;
  };
  const inputs = [o.selection(), o.args(), o.answers, o.candidates!] as const;
  const rest = [false, null, o.table(log) as never, o.assignments!, [], decide] as const;
  const [outcome, beside, program] = during(x, (): readonly [ObservedResult, Beside, ProgramWork] => {
    if (level === "answer" || level === "candidates") {
      const m = new CallWork();
      const r = runCalls(...inputs, level, ...rest, m);
      return [r.outcome, { entry: "calls", keys: Object.keys(r), diagnostic: r.diagnostic }, m.root.program];
    }
    if (level === "basis") {
      const m = new ProduceWork();
      const r = runBasis(...inputs, level, ...rest, m);
      return [r.outcome, { entry: "basis", keys: Object.keys(r), basis: r.basis, links: r.links, bytes: r.basis === null ? null : basisBytes(r.basis) }, m.root.program];
    }
    const m = new RetainWork();
    const r = runReplay(...inputs, level, ...rest, o.context!(), m);
    const items = r.record === null ? null : [
      basisBytes(r.basis), replayItemBytes(replayRecordEvaluation(r.record)), replayItemBytes(replayRecordReplay(r.record)), rootBindingBytes(replayRecordRoot(r.record)),
    ];
    return [r.outcome, { entry: "replay", keys: Object.keys(r), basis: r.basis, links: r.links, record: r.record, items }, m.produce.root.program];
  });
  closed = true;
  const got = outcome.ok ? "ok" : { reason: outcome.reason, site: outcome.site };
  assert.deepEqual(got, c.expected, `outcome at ${level}: ${c.name}`);
  return { c, level, lab, outcome, beside, log, seen, program, x };
}

/** The sealed observation of a refusal, its projection, its exact item and everything a refusal lacks. */
function refused(r: Ran, expected: Refusal): Uint8Array {
  const what = `${r.level}: ${r.c.name}`;
  assert.deepEqual(Object.keys(r.outcome).sort(), ["observation", "ok", "reason", "site"], `${what}: no run and no partial output`);
  const o = r.outcome.observation;
  assert.equal(observationForm(o), "refusal");
  assert.deepEqual(observationRefusal(o), expected, `${what}: the sealed observation`);
  const projected = projectObservation(o);
  assert.deepEqual([observationForm(projected), observationRefusal(projected)], ["refusal", expected]);
  for (const record of ["answer", "candidates"] as const) {
    assert.throws(() => observationFields(o, record), TypeError);
    assert.throws(() => observationLabels(o, record), TypeError);
    assert.throws(() => observationField(o, record, 0), TypeError);
  }
  const item = itemOf(expected);
  const holds = (p: PortableResult) => {
    assert.equal(hexOf(resultBytes(p)), item.toString("hex"), `${what}: the exact item`);
    assert.deepEqual([resultForm(p), resultLength(p), hexOf(resultDigest(p))], ["refusal", item.length, digestOf(item)]);
    assert.deepEqual(resultRefusal(p), wide(expected));
    for (const record of ["answer", "candidates"] as const) {
      assert.throws(() => resultFields(p, record), TypeError);
      assert.throws(() => resultLabels(p, record), TypeError);
      assert.throws(() => resultField(p, record, 0), TypeError);
    }
  };
  const encoded = encodeObservation(o);
  holds(encoded);
  holds(projectResult(encoded));
  holds(encodeObservation(projected));
  const d = decodeResult(resultBytes(encoded), new Uint8Array(Buffer.from(digestOf(item), "hex")));
  assert.ok(d.ok, `${what}: decodes at the hand digest`);
  holds(d.result);
  return resultBytes(encoded);
}

/** The unchanged success at its own level: handoff §3, the Withdraw Basis and replay §19. */
function succeeded(r: Ran): void {
  const local = encodeObservation(r.outcome.observation);
  assert.deepEqual(measured(resultBytes(local)), [...(r.level === "answer" ? ANSWER : CANDIDATES)], `${r.level}: handoff §3`);
  assert.deepEqual(measured(resultBytes(projectResult(local))), [...ANSWER]);
  if (r.beside.entry === "basis") assert.deepEqual(measured(r.beside.bytes!), [...BASIS]);
  if (r.beside.entry === "replay") assert.deepEqual(r.beside.items!.map(measured), [BASIS, EVALUATION, REPLAY, INVOCATION.replay].map((x) => [...x]));
}

/** The separate parts of each entry point, and the execution decision that was actually put to the caller. */
function beside(r: Ran): void {
  const what = `${r.level}: ${r.c.name}`;
  const b = r.beside;
  if (b.entry === "calls") {
    assert.deepEqual(b.keys.sort(), ["diagnostic", "outcome"]);
    // The policy call at [1] was entered in every case, before anything failed.
    assert.ok(b.diagnostic !== null, `${what}: the authorized diagnostic stays`);
    assert.equal(traceEntries(b.diagnostic), 1);
    const { parent, instruction, path } = traceEntry(b.diagnostic, 0);
    assert.deepEqual([parent, instruction, path], [null, 1, [1]], what);
    assert.deepEqual(measured(rootBindingBytes(traceRoot(b.diagnostic))), [...INVOCATION[r.level as "answer" | "candidates"]], `${what}: the requested level in the root`);
    if (!r.outcome.ok) assert.throws(() => traceInstance(b.diagnostic!, 0), TypeError, "a refusal links to no run");
  } else if (!r.outcome.ok) {
    if (b.entry === "basis") assert.deepEqual([b.keys.sort(), b.basis, b.links], [["basis", "links", "outcome"], null, null], what);
    else assert.deepEqual([b.keys.sort(), b.basis, b.links, b.record], [["basis", "links", "outcome", "record"], null, null, null], what);
  }
  const execution = {
    kind: "execution", path: [], pin: PIN.ONE, selection: ["verdicts"], level: r.level, candidates: ["support"], batch: false,
    publications: [{ path: [], ref: ONE_PUB }], ...(b.entry === "calls" ? { recordCalls: true } : {}),
  };
  assert.deepEqual(r.seen[0], execution, `${what}: the execution decision`);
  assert.equal(r.seen.filter((d) => d.kind === "execution").length, 1);
}

/** Which bodies met at one address, and what standing saw. The real algorithms decided both. */
function boundaries(r: Ran): void {
  const { c, x } = r;
  const what = `${r.level}: ${c.name}`;
  assert.equal(x.comparisons, 1, `${what}: one continuing comparison`);
  // Each accepted body arrives at its own checked Ref. The label never touches it.
  for (const e of x.encounters) assert.equal(digestOf(e.bytes), e.ref);
  // Filing n with b instead of a gives the same refusal and schedule. Check the actual
  // labels independently of the PAIR table used to construct the substitution.
  const expectedAddresses = c.comparison === "own" ? [] : x.encounters.map(({ ref }) => {
    if (c.comparison === "a with b") return ref === REF.a ? REF.b : ref;
    if (ref !== REF.n) return ref;
    return c.comparison === "n with a" ? REF.a : REF.b;
  });
  assert.deepEqual(x.addresses, expectedAddresses, `${what}: addresses used by the continuing comparison`);
  const conflicts = x.encounters.filter((e) => e.seen === "conflict").map((e) => e.ref);
  if (c.comparison === "own" || c.withheld === 1) assert.deepEqual(conflicts, [], what);
  else {
    // The first arrival holds the address. The other, unequal body conflicts each time it arrives.
    // How often it arrives belongs to the plan.
    const [filed, address] = PAIR[c.comparison];
    const [first, second] = c.comparison === "a with b" ? [filed, address] : [address, filed];
    assert.deepEqual([...new Set(conflicts)], [REF[second]], what);
    const one = x.encounters.findIndex((e) => e.ref === REF[first]);
    const two = x.encounters.findIndex((e) => e.ref === REF[second]);
    assert.ok(one >= 0 && one < two, `${what}: both bodies are encountered`);
    assert.notEqual(hexOf(x.encounters[one]!.bytes), hexOf(x.encounters[two]!.bytes));
  }
  if (c.comparison !== "own" || c.withheld !== null) {
    assert.deepEqual(x.standings, [], `${what}: standing never runs`);
    return;
  }
  assert.deepEqual(x.standings, [{
    groups: [{ target: REF.b, pairs: [[REF.n, "suppress"]] }, { target: REF.a, pairs: [] }, { target: REF.n, pairs: [] }],
    extras: c.extra ? 1 : 0, outcome: c.extra ? "cycle" : "success",
  }], `${what}: b, a, n in that order, one extra pair at n alone`);
}

/** This witness's schedule (09 §6): every callback in order through the last finished batch, and the work it counts. */
function plan(r: Ran): void {
  const { c, lab, log } = r;
  const what = `plan at ${r.level}: ${c.name}`;
  const { fresh, entries, uses } = planOf(c);
  const asked = log.filter((x) => x.kind === "pins").map((x) => [...lab.questions.values()].find((q) => q.component === x.route && q.q === x.arg)!.number);
  assert.deepEqual(asked, entries, `${what}: the questions in first-use order`);
  assert.deepEqual(log, fresh.flatMap((qs) => callsOf(lab, qs)), `${what}: every callback in order`);
  // The actual Refs reaching the comparison: each new question's observation and receipt, then its delivered bodies.
  const reached = entries.flatMap((q) => {
    const ev = lab.evidence.get(q)!;
    return [digestOf(ev.o), digestOf(ev.z), ...(q === c.withheld ? [] : lab.questions.get(q)!.candidates.map(digestOf))];
  });
  assert.deepEqual(r.x.encounters.map((e) => e.ref), reached, `${what}: the bodies that reach the comparison`);
  const count = (kind: Call["kind"]) => log.filter((x) => x.kind === kind).length;
  assert.deepEqual([count("pins"), count("answer"), count("lookup")], [entries.length, entries.length, 2 * entries.length], what);
  const s = r.program.demands.sequence;
  assert.deepEqual([s.uses, s.entries, s.hits, s.pins, s.answers], [uses, entries.length, uses - entries.length, entries.length, entries.length], what);
  // n → b is judged once b's header, n's header and n's proof are complete, even when 16 or 17 is missing.
  const k = r.program.demands.correct;
  const own = c.comparison === "own";
  const [judged, visits] = c.withheld === 1 || c.comparison === "a with b" ? [0, 0] : own ? [1, 3] : [0, 1];
  assert.deepEqual([k.judgments, k.traversal.visits], [judged, visits], `${what}: judgments and visits`);
  assert.equal(k.standing.lookups, own && c.withheld === null ? 3 : 0, what);
}

const CONTROL = GRID[0]!;

function cases(selected: readonly Case[], level: Level): Totals {
  const ran = selected.map((c) => run(c, level));
  const items = ran.flatMap((r) => (r.c.expected === "ok" ? (succeeded(r), []) : [refused(r, r.c.expected)]));
  if (selected === GRID) {
    const column = Buffer.concat(items);
    assert.deepEqual([items.length, ...measured(column)], [COLUMN.items, COLUMN.octets, COLUMN.digest], `${level}: §17's column from the actual items`);
  }
  for (const r of ran) beside(r);
  for (const r of ran) boundaries(r);
  for (const r of ran) plan(r);
  const sum = (f: (r: Ran) => number) => ran.reduce((t, r) => t + f(r), 0);
  const count = (kind: Call["kind"]) => sum((r) => r.log.filter((x) => x.kind === kind).length);
  const totals: Totals = {
    runs: ran.length,
    successes: sum((r) => (r.outcome.ok ? 1 : 0)),
    refusals: items.length,
    octets: items.reduce((t, b) => t + b.length, 0),
    entries: sum((r) => r.program.demands.sequence.entries),
    pins: count("pins"), answers: count("answer"), lookups: count("lookup"),
    comparisons: sum((r) => r.x.comparisons),
    conflicts: sum((r) => (r.x.encounters.some((e) => e.seen === "conflict") ? 1 : 0)),
    standings: sum((r) => r.x.standings.length),
    groups: sum((r) => r.x.standings.reduce((t, s) => t + s.groups.length, 0)),
    extras: sum((r) => r.x.standings.reduce((t, s) => t + s.extras, 0)),
  };
  // The original control once more: nothing of a changed run is left behind.
  const again = run(CONTROL, level);
  succeeded(again);
  beside(again);
  boundaries(again);
  plan(again);
  return totals;
}

/** Refusals compare by reason and whole site alone, at Answer and at Candidates. */
function equality(): { compared: number; equal: number } {
  const totals = { compared: 0, equal: 0 };
  for (const level of ["answer", "candidates"] as const) {
    const at = (...x: Parameters<typeof nameOf>) => {
      const c = GRID.find((g) => g.name === nameOf(...x))!;
      return run(c, level).outcome.observation;
    };
    const compare = (what: string, x: Observation, y: Observation, expected: "equal" | "different") => {
      assert.equal(compareObservations(x, y, level), expected, `${level}: ${what}`);
      assert.equal(compareObservations(y, x, level), expected, `${level}: ${what}, reversed`);
      assert.equal(hexOf(resultBytes(encodeObservation(x))) === hexOf(resultBytes(encodeObservation(y))), expected === "equal", `${level}: ${what}, items`);
      totals.compared += 1;
      if (expected === "equal") totals.equal += 1;
    };
    const m = at("own", 16, false);
    const a = at("own", 17, false);
    const conflict = at("n with a", null, false);
    const links = at("a with b", null, false);
    const cycle = at("own", null, true);
    const policy = at("own", 1, false);
    compare("a missing 16 and a missing 17", m, a, "equal");
    compare("two pairs in conflict at 24", conflict, at("n with b", 16, true), "equal");
    compare("only the reason at 24, incomplete and identity-conflict", m, conflict, "different");
    compare("only the reason at 24, incomplete and cycle", m, cycle, "different");
    compare("only the reason at 24, identity-conflict and cycle", conflict, cycle, "different");
    compare("only the site of an identity-conflict", links, conflict, "different");
    compare("only the site of an incomplete", policy, m, "different");
    compare("a refusal and the success", m, at("own", null, false), "different");
  }
  return totals;
}

export function main(args: readonly string[]): unknown {
  // The hand table of questions agrees with the one behind the stores.
  assert.deepEqual(batchesOf("withdraw").map((b) => b.qs), BATCHES);
  const [mode, levels, names] = args;
  if (mode === "equality") return equality();
  assert.equal(mode, "cases");
  const wanted = JSON.parse(names!) as "grid" | string[];
  const selected = wanted === "grid" ? GRID : wanted.map((x) => GRID.find((c) => c.name === x)!);
  return (levels!.split(",") as Level[]).map((level) => {
    assert.ok(LEVELS.includes(level));
    return cases(selected, level);
  });
}
