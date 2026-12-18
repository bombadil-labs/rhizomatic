// Slice 4.8 (docs/alg2/4-8-calls.md), evidence 1: invocation cases §§16–18 from signed
// deliveries. Every program, item, request, decision, entry and outcome below is first derived
// by hand (./entered-fixture.ts, ./invocation-fixture.ts, ./result-fixture.ts) and checked against
// the published lengths and digests before any witness call; the witness must then reproduce it.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeInvocation, identityDigest } from "../src/invocation.ts";
import { encodeObservation, resultBytes, projectResult } from "../src/result.ts";
import { observationForm } from "../src/observation.ts";
import { runCall, runDecision, runDecisions, runInstance, runInstances, runObserved, runResults } from "../src/program.ts";
import { compareRoot, rootBindingBytes, rootBindingDigest } from "../src/root.ts";
import {
  compareCall, instanceEntry, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceLength, traceRoot, CallWork, type RunCallsResult,
} from "../src/calls.ts";
import { encodeValue } from "../src/value.ts";
import {
  arm, bodyAt, catalogStore, cases, clean, component, ctxColumn, decider, derive, directSelection, ECHO16, exec, hex, INSPECT16, KEYS, LABELS,
  PAIR, PAIR_EMPTY, PAIR_X, pointersAt, QUEUE, runPairCase, SAME_AS_LANDED, SCAN, sha, T, unhex, x, XB, type Logged, type PairCase, type State,
} from "./entered-fixture.ts";
import { callHex, rootHex, type RootSpec } from "./invocation-fixture.ts";
import { answerItem, candidatesItem, field, measure, refusalItem } from "./result-fixture.ts";
import { qValue } from "./policy-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Published values, by hand, before any witness call

const PUBLISHED: [string, string, number, string][] = [
  ["Assertion of x", hex(XB), 86, "5b5e06856d72930334cb15cb350769c43eceb1fbd0caf3cedae6b3e13c790ddc"],
  ["Echo", ECHO16, 115, "b0f8890eeaa9a4ca2630df4304190ca969bfacc767d447a730778c1b38a75ea2"],
  ["Scan", SCAN, 423, "36309565ab1993c43672182b35be818179a01fcf8edca1b5a60d18fe263a058f"],
  ["Inspect", INSPECT16, 493, "64e0b07ecc0988450cb9533cb4f01932de06efea13f9462a257db1e807b54e89"],
  ["Queue", QUEUE, 312, "d804d8fe092d33c977d56d22626fd574c21b7b1fa008c470146f6dd70efaf99c"],
  ["Pair", PAIR, 388, "397470c94350e85bcf95d7ef4ef186bfbf7aa0c12170607c2345faaa7b021277"],
];
const C_SLOT = [[component("C")]];
const root16 = (pin: string, outputs: number[], level: RootSpec["level"] = "answer"): string =>
  clean(rootHex({ pin, publications: [], args: [PAIR_X], outputs, candidates: [], level, at: null, batch: false, slots: C_SLOT, restrictions: [] }));
const SCAN_ORIGINAL = root16(sha(SCAN), [0]);
const SCAN_REPEATED = root16(sha(SCAN), [1]);
const ECHO_1 = clean(callHex(sha(SCAN_REPEATED), 2, [PAIR_X, PAIR_EMPTY]));
const ECHO_2 = clean(callHex(sha(SCAN_REPEATED), 2, [PAIR_X, PAIR_X]));
const QUEUE_ROOT = root16(sha(QUEUE), [0]);
const INSPECT_AT_0 = clean(callHex(sha(QUEUE_ROOT), 0, [PAIR_X]));
const KEYS_FIELD = (label: string) => field(label, qValue([x]));
const ANSWER_REPEATED = clean(answerItem([KEYS_FIELD("repeated")]));
const ANSWER_QUEUE = clean(answerItem([KEYS_FIELD("queue")]));
const ITEMS_16: [string, string, number, string][] = [
  ["Scan, original alone", SCAN_ORIGINAL, 146, "76aacd80c3e14aaf95c7c5f5aa74b857d0a48850dbd883a10aa8ce81b3ea4077"],
  ["Scan, repeated alone", SCAN_REPEATED, 146, "2e160eaa55557c6601c3d1a9d284cea0d41c9bda1e5a6e764a471c7fb8b95b83"],
  ["Echo at 2, state 1", ECHO_1, 125, "6799dc4a63c67b5be158832c2e367a2aaf5f0717e4a87961a728a10970b70e25"],
  ["Echo at 2, state 2", ECHO_2, 160, "16194ab71e5fa26fc15d4e1bd39077191c2329485ea2350cc97f9bb96ba3e6d2"],
  ["Answer for repeated, either success", ANSWER_REPEATED, 99, "c75e96c6d6182c56c75e97433e95999f8634593c691da3f0656a0f9d86a8a890"],
  ["Queue, queue selected", QUEUE_ROOT, 146, "85d6435e87af0695552d2173f22ad522aa774febd68b797841ec4ba533007eb4"],
  ["Inspect at 0", INSPECT_AT_0, 112, "1dc9742d84b7b4bbb4a410fd756ca9cf00cdb6c3350e3efc0644a0c2d1e8c978"],
  ["Answer for queue, state 2", ANSWER_QUEUE, 96, "fce2ff75359062f9a0a7f4d01d6a47ae10910a19d2e1a7db903580076c11d48c"],
];
const PAIR_BOTH = derive({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 1 });
const ITEMS_17: [string, string, number, string][] = [
  ["Root", PAIR_BOTH.root, 161, "47d1080b5fbdcf3e5b2842c1642a156dd0fd5fdb0999f3168bb5b554887bbd09"],
  ["Scan at [0]", PAIR_BOTH.entries[0]!.item, 112, "00d6a003f21c11489e21119e885f8b20af9d78104c89027403e2ebbbc1e7e106"],
  ["Echo at [0,2], C in 1", derive({ level: "answer", bind: "CD", sel: [0, 1], c: 1, d: 1 }).entries[1]!.item, 125,
    "aecae8835d83c3ebf6973e1782071cd9d2fff14297dd2a3b807151e20f1ca6ba"],
  ["Echo at [0,2], C in 2", PAIR_BOTH.entries[1]!.item, 160, "aa9f29dae3e4dceab8ec015982cb9464fb3c9f74d5d12a5254308cfe04a766c1"],
  ["Scan at [1]", PAIR_BOTH.entries[2]!.item, 112, "29629b7127918f3fd30d5bcb38ce7c1d04be52fc03aa60a3199874a653e60ff7"],
  ["Echo at [1,2], D in 1", PAIR_BOTH.entries[3]!.item, 125, "ed654fe4d4503865dd44655f4a9bbd102d92c1321cc13a26634f05205c98c3c8"],
  ["Echo at [1,2], D in 2", derive({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 }).entries[3]!.item, 160,
    "5c6a5a94b57b6bf795a205d69b2eae383200ab83b2fd012f727779ec90a32be1"],
];
const site = (...ks: number[]) => ks.map((k) => ["instructions", k] as const);
const RESULTS: [string, string, number, string][] = [
  ["Scan, incomplete at 0", clean(refusalItem("incomplete", site(0))), 65, "622ab065d3d6812e5ab92ba9750be7767ffd27e9be85c57a1b1732da4c7c4e98"],
  ["Pair, incomplete at 0/0", clean(refusalItem("incomplete", site(0, 0))), 80, "e0125122d57f436d0546ff10f152cca7fab58a443b93c984042f480c5f437d61"],
  ["Pair, incomplete at 1/0", clean(refusalItem("incomplete", site(1, 0))), 80, "d67ccdfba224b2fd8bf79da55b0bc1b4b92289ab4e81b8444d23a7bc035eaac6"],
  ["Queue, invalid-binding at 0/2", clean(refusalItem("invalid-binding", site(0, 2))), 85, "0883d658f775f732e0850d0c675cf06096849b27b85719af852285e39c8408c2"],
  ["Pair, invalid-binding at 1/2", clean(refusalItem("invalid-binding", site(1, 2))), 85, "8fc2870370fbb8042b5c39167fa42b4f961329ced6aea719da0455e2ee3367a1"],
  ["Execution denied, invalid-binding at root", clean(refusalItem("invalid-binding", [])), 55, "bf5a84e4a7d78a343af1c7cbe5c3fa7335c13374297d0c559dfd31070dc50251"],
  ["Scan, repeated, Candidates", clean(candidatesItem([KEYS_FIELD("repeated")], [])), 108, "d0812224486d0dc88feae5411f41394ff576b77b7bbaac9f86b7df6760b32990"],
  ["Pair, both, Answer", clean(answerItem([KEYS_FIELD("left"), KEYS_FIELD("right")])), 149, "4c60c953c91e97a3d222a2ed2c74680b8027a41bac0d6680661fd43748c12778"],
  ["Pair, both, Candidates", clean(candidatesItem([KEYS_FIELD("left"), KEYS_FIELD("right")], [])), 158, "ae04274bf31161f029ea22a7148525be4a6d3d57e6eebfcb34a39e1c2b5a3042"],
];

describe("§§16–18 by hand, before any witness call", () => {
  test("the five programs and the assertion of x", () => {
    SAME_AS_LANDED();
    for (const [name, h, octets, digest] of PUBLISHED) assert.deepEqual(measure(h), [octets, digest], name);
  });
  test("every item of §16 and §17", () => {
    for (const [name, h, octets, digest] of [...ITEMS_16, ...ITEMS_17]) assert.deepEqual(measure(h), [octets, digest], name);
    // The two Scan items differ only at the instruction; their digests are the Echo parents.
    const [s0, s1] = [PAIR_BOTH.entries[0]!.item, PAIR_BOTH.entries[2]!.item];
    const diff = [...unhex(s0)].flatMap((b, i) => (b === unhex(s1)[i] ? [] : [i]));
    assert.deepEqual(diff, [62]);
    assert.ok(PAIR_BOTH.entries[1]!.item.includes(sha(s0)) && PAIR_BOTH.entries[3]!.item.includes(sha(s1)));
    // An empty second argument takes 35 fewer octets.
    assert.equal(unhex(ECHO_2).length - unhex(ECHO_1).length, 35);
  });
  test("the 216 cases: totals, distinct items and both concatenations", () => {
    const all = cases().map(derive);
    assert.equal(all.length, 216);
    assert.equal(all.filter((e) => e.outcome.ok).length, 136);
    const sites = all.filter((e) => !e.outcome.ok).map((e) => (e.outcome as { site: string }).site);
    assert.deepEqual([sites.length, sites.filter((s) => s === JSON.stringify(site(0, 0))).length, sites.filter((s) => s === JSON.stringify(site(1, 0))).length], [80, 48, 32]);
    assert.equal(all.reduce((n, e) => n + e.reads, 0), 264);
    assert.equal(all.reduce((n, e) => n + e.requests.length, 0), 240);
    const calls = all.flatMap((e) => e.entries);
    assert.deepEqual([calls.length, calls.filter((c) => c.path.length === 1).length, calls.filter((c) => c.path.length === 2).length], [448, 264, 184]);
    assert.equal(calls.filter((c) => c.item.endsWith(clean(PAIR_EMPTY))).length, 92);
    assert.deepEqual([new Set(all.map((e) => e.root)).size, new Set(calls.map((c) => c.item)).size], [24, 96]);
    assert.deepEqual(measure(all.map((e) => e.root).join("")), [34794, "ca7b139316e05107f08492305da5ea8849d3ae25e9d0ed44062dc930d7a15604"]);
    assert.deepEqual(measure(calls.map((c) => c.item).join("")), [55788, "b4e7259cdded2347e026d382ff065bd4ba03dc0a0ac5c96e463a181f79690be2"]);
    // The 24 reuses: both outputs, both slots bound to C, C in 1 or 2.
    const reuses = cases().filter((k, i) => all[i]!.reads > all[i]!.requests.length);
    assert.equal(reuses.length, 24);
    assert.ok(reuses.every((k) => k.bind === "CC" && k.sel.length === 2 && k.c !== 0));
  });
  test("the nine portable results", () => {
    for (const [name, h, octets, digest] of RESULTS) assert.deepEqual(measure(h), [octets, digest], name);
  });
});

// ---------------------------------------------------------------------------------------------
// Helpers over the witness

const sitesOf = (ds: readonly { kind: string; path: readonly number[] }[]) =>
  ds.map((d) => [d.kind, [...d.path], "ordinal" in d ? (d as { ordinal: number }).ordinal : null] as const);
/** Every entry of a trace: path, parent, instruction and the exact item, read back with its digest. */
function entriesOf(r: RunCallsResult) {
  const t = r.diagnostic!;
  const out = [];
  for (let i = 0; i < traceEntries(t); i += 1) {
    const e = traceEntry(t, i);
    const bytes = traceBytes(t, i);
    assert.equal(traceLength(t, i), bytes.length);
    assert.equal(e.length, bytes.length);
    assert.equal(hex(traceDigest(t, i)), sha(bytes));
    // Each emitted item passes the default 4.5 reader with its digest, and compares equal.
    const d = decodeInvocation("call", bytes, traceDigest(t, i));
    assert.ok(d.ok, "a call item reads back");
    assert.equal(compareCall(t, i, d.identity), true);
    out.push({ path: e.path, parent: e.parent, instruction: e.instruction, item: hex(bytes) });
  }
  return out;
}
const outcomeOf = (r: RunCallsResult) => {
  const o = r.outcome;
  if (!o.ok) return { ok: false, site: JSON.stringify(o.site) };
  const res: { ok: true; left?: "x"; right?: "x" } = { ok: true };
  for (const v of runResults(o.run)) {
    assert.equal(hex(encodeValue(v.value).bytes), clean(qValue([x])));
    res[v.label as "left" | "right"] = "x";
  }
  return res;
};
const answers = (log: readonly Logged[]) => log.filter((c) => c.kind === "answer").map((c) => [c.route, c.arg] as const);

// ---------------------------------------------------------------------------------------------
// §18 in full

describe("§18: which calls did the reader enter?", () => {
  test("each of the 216 cases: decisions, logical uses, physical requests, entries, paths, arguments, outcome, observation and root", () => {
    const meter = new CallWork();
    const roots: string[] = [];
    const calls: string[] = [];
    let reads = 0;
    for (const k of cases()) {
      const want = derive(k);
      for (const reverse of [false, true]) {
        const stepsBefore = meter.root.program.toJSON().steps;
        const { r, log, seen, arm: a } = runPairCase(k, { reverse, meter });
        // Logical body reads, a reuse included: one step per demanded read reached.
        assert.equal(meter.root.program.toJSON().steps - stepsBefore, want.reads);
        const name = `${JSON.stringify(k)} reverse=${reverse}`;
        assert.deepEqual(sitesOf(seen), want.decisions.map(([kind, path, ord]) => [kind, path, ord]), name);
        assert.equal(seen[0]!.kind === "execution" && seen[0]!.recordCalls, true);
        assert.deepEqual(answers(log), want.requests, name);
        const t = r.diagnostic!;
        assert.equal(hex(rootBindingBytes(traceRoot(t))), want.root, name);
        assert.deepEqual(entriesOf(r), want.entries, name);
        assert.deepEqual(outcomeOf(r), want.outcome, name);
        // The observation at the level the run exposes: Answer at answer, Candidates otherwise.
        const ob = r.outcome.observation;
        if (r.outcome.ok) {
          assert.equal(observationForm(ob), k.level === "answer" ? "answer" : "candidates");
          assert.equal(runObserved(r.outcome.run).level, k.level === "answer" ? "answer" : "candidates");
          const d0 = runDecision(r.outcome.run, 0);
          assert.ok(d0.kind === "execution");
          assert.deepEqual([d0.level, d0.recordCalls, d0.batch, d0.publications, d0.candidates, d0.selection],
            [k.level, true, false, [], [], reverse ? k.sel.map((i) => LABELS[i]).reverse() : k.sel.map((i) => LABELS[i])]);
          assert.equal(runDecisions(r.outcome.run), 11);
          // Links both ways with the run's entered instances.
          assert.equal(runInstances(r.outcome.run), traceEntries(t) + 1);
          assert.equal(instanceEntry(t, 0), null);
          for (let i = 0; i < traceEntries(t); i += 1) {
            const inst = traceInstance(t, i);
            assert.equal(instanceEntry(t, inst), i);
            assert.deepEqual(runInstance(r.outcome.run, inst).path, traceEntry(t, i).path);
          }
        } else {
          assert.equal(observationForm(ob), "refusal");
          assert.ok(!("run" in r.outcome));
          assert.throws(() => traceInstance(t, 0), traceEntries(t) === 0 ? RangeError : TypeError);
          assert.throws(() => instanceEntry(t, 0), TypeError);
        }
        // Armed routes and decisions: inspection reads nothing.
        assert.deepEqual(a.reads, []);
        if (!reverse) {
          roots.push(want.root);
          calls.push(...want.entries.map((e) => e.item));
          reads += want.reads;
        }
      }
    }
    assert.deepEqual(measure(roots.join("")), [34794, "ca7b139316e05107f08492305da5ea8849d3ae25e9d0ed44062dc930d7a15604"]);
    assert.deepEqual(measure(calls.join("")), [55788, "b4e7259cdded2347e026d382ff065bd4ba03dc0a0ac5c96e463a181f79690be2"]);
    // 432 executions, 896 items, 2 × 2,376 decisions on one meter.
    assert.deepEqual([meter.executions, meter.diagnostics, meter.items, meter.attempts], [432, 432, 896, 896]);
    assert.equal(meter.writtenOctets, 2 * 55_788);
    const p = meter.root.program;
    assert.deepEqual([p.executionDecisions, p.slotDecisions, p.argumentDecisions, p.keyDecisions], [432, 432 * 4, 432 * 4, 432 * 2]);
    assert.equal(p.executionDecisions + p.slotDecisions + p.argumentDecisions + p.keyDecisions, 2 * 2_376);
    assert.deepEqual([meter.root.bindings, meter.root.refusals, meter.root.roots], [432, 0, 432]);
    assert.equal(reads, 264);
  });

  test("the nine result items, the projections of Basis and Replay, and refusals that carry no root or call", () => {
    const enc = (r: RunCallsResult) => hex(resultBytes(encodeObservation(r.outcome.observation)));
    const want = new Map(RESULTS.map(([n, h]) => [n, h]));
    // Pair at 0/0 and 1/0.
    assert.equal(enc(runPairCase({ level: "replay", bind: "CD", sel: [0, 1], c: 0, d: 2 }).r), want.get("Pair, incomplete at 0/0"));
    assert.equal(enc(runPairCase({ level: "basis", bind: "CD", sel: [0, 1], c: 2, d: 0 }).r), want.get("Pair, incomplete at 1/0"));
    // Pair, both, at every level.
    for (const level of ["answer", "candidates", "basis", "replay"] as const) {
      const r = runPairCase({ level, bind: "CD", sel: [0, 1], c: 2, d: 1 }).r;
      assert.equal(enc(r), want.get(level === "answer" ? "Pair, both, Answer" : "Pair, both, Candidates"), level);
      if (level !== "answer") assert.equal(hex(resultBytes(projectResult(encodeObservation(r.outcome.observation)))), want.get("Pair, both, Answer"));
    }
    // Pair, invalid-binding at 1/2: deny the last flow in the right branch, even for [0] alone.
    for (const sel of [[0], [1], [0, 1]] as (0 | 1)[][]) {
      const { r, log, seen } = runPairCase({ level: "answer", bind: "CD", sel, c: 2, d: 2 }, {
        deny: (d) => d.kind === "argument" && d.path.length === 1 && d.path[0] === 1 && d.ordinal === 2,
      });
      assert.equal(enc(r), want.get("Pair, invalid-binding at 1/2"));
      assert.equal(r.diagnostic, null);
      assert.deepEqual(log, []);
      assert.equal(seen.length, 11);
    }
    // Execution denied on recordCalls alone.
    const denied = runPairCase({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 }, { deny: (d) => d.kind === "execution" && d.recordCalls === true });
    assert.equal(enc(denied.r), want.get("Execution denied, invalid-binding at root"));
    assert.deepEqual([denied.r.diagnostic, denied.log.length, denied.seen.length], [null, 0, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// §16: Scan and Queue

function scanRun(selected: string, s: State, level: "answer" | "candidates" | "basis" | "replay" = "answer", meter = new CallWork()) {
  const log: Logged[] = [];
  const a = arm();
  const { decide, seen } = decider(a);
  const r = exec({
    selection: directSelection(SCAN, [ECHO16]), answers: [selected], level, table: [ctxColumn("C", s, catalogStore("C", s), log, a)],
    assignments: [["catalog", [0]]], decide, meter,
  });
  a.on = true;
  return { r, log, seen, a };
}
function queueRun(s: State, pointers: "supply" | "withhold", deny: (d: { kind: string; path: readonly number[]; ordinal?: number }) => boolean = () => false) {
  const log: Logged[] = [];
  const a = arm();
  const { decide, seen } = decider(a, deny as never);
  const r = exec({
    selection: directSelection(QUEUE, [INSPECT16]), answers: ["queue"], table: [ctxColumn("C", s, catalogStore("C", s, { pointers }), log, a)],
    assignments: [["evidence", [0]]], decide,
  });
  a.on = true;
  return { r, log, seen, a };
}

describe("§16: did Echo receive an empty argument?", () => {
  test("original alone: Scan asks nothing and enters no call; the trace has the root and no entry", () => {
    for (const s of [0, 1, 2] as const) {
      const { r, log } = scanRun("original", s);
      assert.ok(r.outcome.ok);
      assert.deepEqual(log, []);
      assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic!))), SCAN_ORIGINAL);
      assert.equal(traceEntries(r.diagnostic!), 0);
      assert.throws(() => traceEntry(r.diagnostic!, 0), RangeError);
      const d = decodeInvocation("call", unhex(ECHO_1));
      assert.ok(d.ok);
      assert.throws(() => compareCall(r.diagnostic!, 0, d.identity), RangeError);
    }
  });
  test("repeated alone: the same root in all three states; 0 refuses before entry; 1 and 2 enter Echo with ∅ and {(x)}", () => {
    for (const s of [0, 1, 2] as const) {
      const { r, log } = scanRun("repeated", s);
      const t = r.diagnostic!;
      assert.equal(hex(rootBindingBytes(traceRoot(t))), SCAN_REPEATED);
      assert.deepEqual(answers(log), [["C", clean(bodyAt("C", s))]]);
      if (s === 0) {
        assert.ok(!r.outcome.ok);
        assert.deepEqual([r.outcome.reason, r.outcome.site], ["incomplete", site(0)]);
        assert.equal(traceEntries(t), 0);
        // No call was entered, so even position zero is outside the trace.
        assert.throws(() => traceInstance(t, 0), RangeError);
        assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), RESULTS[0]![1]);
        continue;
      }
      assert.ok(r.outcome.ok);
      assert.deepEqual(entriesOf(r), [{ path: [2], parent: null, instruction: 2, item: s === 1 ? ECHO_1 : ECHO_2 }]);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), ANSWER_REPEATED);
      // The run's call record holds the same actual arguments.
      const c = runCall(r.outcome.run, 0, 2);
      assert.ok(c.executed);
      assert.deepEqual(c.arguments.map((v) => hex(encodeValue(v).bytes)), [clean(qValue([x])), clean(qValue(s === 2 ? [x] : []))]);
    }
    // Candidates: an empty candidate record, the same bytes from Basis and Replay requests.
    for (const level of ["candidates", "basis", "replay"] as const) {
      const { r } = scanRun("repeated", 2, level);
      assert.equal(hex(resultBytes(encodeObservation(r.outcome.observation))), RESULTS[6]![1]);
      assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic!))), root16(sha(SCAN), [1], level));
    }
  });
  test("Queue in 2: pointers supplied gives (x); withheld refuses at 0/2 with Inspect already entered; a denied key flow at 0/2", () => {
    const ok = queueRun(2, "supply");
    assert.ok(ok.r.outcome.ok);
    assert.equal(hex(resultBytes(encodeObservation(ok.r.outcome.observation))), ANSWER_QUEUE);
    assert.deepEqual(entriesOf(ok.r), [{ path: [0], parent: null, instruction: 0, item: INSPECT_AT_0 }]);
    assert.deepEqual(answers(ok.log), [["C", clean(bodyAt("C", 2))], ["C", clean(pointersAt("C", 2))]]);
    const no = queueRun(2, "withhold");
    assert.ok(!no.r.outcome.ok);
    assert.deepEqual([no.r.outcome.reason, no.r.outcome.site], ["incomplete", site(0, 2)]);
    assert.deepEqual(entriesOf(no.r), [{ path: [0], parent: null, instruction: 0, item: INSPECT_AT_0 }]);
    // The exact 80-octet refusal of result bytes §2, which carries no root or call.
    const refusal = hex(resultBytes(encodeObservation(no.r.outcome.observation)));
    assert.deepEqual(measure(refusal), [80, "dfb031f7214ba0266562085ef40ddff061ecc20948c6c980c749af5fa0780b47"]);
    assert.ok(!refusal.includes(sha(QUEUE_ROOT)) && !refusal.includes(sha(INSPECT_AT_0)));
    const denied = queueRun(2, "supply", (d) => d.kind === "key" && d.path.length === 1 && d.path[0] === 0 && d.ordinal === 2);
    assert.ok(!denied.r.outcome.ok);
    assert.deepEqual([denied.r.outcome.reason, denied.r.outcome.site], ["invalid-binding", site(0, 2)]);
    assert.equal(hex(resultBytes(encodeObservation(denied.r.outcome.observation))), RESULTS[3]![1]);
    assert.deepEqual([denied.r.diagnostic, denied.log], [null, []]);
  });
});

// ---------------------------------------------------------------------------------------------
// §17: whose Echo was it?

describe("§17: whose Echo was it?", () => {
  test("both supplied: [0], [0,2], [1], [1,2]; the Scan digests are the Echo parents; only the parent differs between grandchildren", () => {
    const { r } = runPairCase({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 });
    const es = entriesOf(r);
    assert.deepEqual(es.map((e) => [e.path, e.parent]), [[[0], null], [[0, 2], 0], [[1], null], [[1, 2], 2]]);
    const t = r.diagnostic!;
    assert.equal(hex(identityDigest((() => {
      const d = decodeInvocation("call", traceBytes(t, 1));
      assert.ok(d.ok);
      return d.identity;
    })())), hex(traceDigest(t, 1)));
    assert.ok(es[1]!.item.includes(hex(traceDigest(t, 0))) && es[3]!.item.includes(hex(traceDigest(t, 2))));
    const diff = [...unhex(es[1]!.item)].flatMap((b, i) => (b === unhex(es[3]!.item)[i] ? [] : [i]));
    assert.ok(diff.every((i) => i >= 30 && i < 62), "only the parent digest differs");
    // A claim naming the other Scan as parent fails at entry 1; selecting the other entry with the same values fails too.
    const other = decodeInvocation("call", unhex(clean(callHex(hex(traceDigest(t, 2)), 2, [PAIR_X, PAIR_X]))));
    assert.ok(other.ok);
    assert.equal(compareCall(t, 1, other.identity), false);
    assert.equal(compareCall(t, 3, other.identity), true);
    // The root claim compares through 4.7.
    const root = decodeInvocation("root", unhex(PAIR_BOTH.root), unhex(sha(PAIR_BOTH.root)));
    assert.ok(root.ok);
    assert.equal(compareRoot(traceRoot(t), root.identity), true);
    assert.equal(hex(rootBindingDigest(traceRoot(t))), sha(PAIR_BOTH.root));
  });
  test("b bound to C too: both Scan reads use one store answer, all four calls occur, and the root changes all four identities", () => {
    const { r, log } = runPairCase({ level: "answer", bind: "CC", sel: [0, 1], c: 2, d: 0 });
    assert.equal(answers(log).length, 1);
    const cc = entriesOf(r);
    assert.equal(cc.length, 4);
    const cd = entriesOf(runPairCase({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 }).r);
    for (let i = 0; i < 4; i += 1) assert.notEqual(cc[i]!.item, cd[i]!.item);
  });
});

void [KEYS, T, sha];
