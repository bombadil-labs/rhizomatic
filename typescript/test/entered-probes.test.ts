// Slice 4.8 (docs/alg2/4-8-calls.md), evidence 6: one small named test per fault of the brief, so
// that each disposable mutant can be run against its own test alone. Each expectation is the hand
// model of ./entered-fixture.ts or the hand encoder of ./invocation-fixture.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeInvocation } from "../src/invocation.ts";
import { observationForm } from "../src/observation.ts";
import { runDecision, runObserved, type Decision } from "../src/program.ts";
import { rootBindingBytes } from "../src/root.ts";
import { CallWork, compareCall, traceBytes, traceEntries, traceRoot, type RunCallsResult } from "../src/calls.ts";
import { runCallsFor } from "../src/internal/calls.ts";
import {
  arm, catalogStore, clean, ctxColumn, decider, derive, directSelection, ECHO16, hex, KEYS, PAIR, PAIR_EMPTY, PAIR_X, runPairCase, SCAN, sha, unhex,
  type Logged, type State,
} from "./entered-fixture.ts";
import { callHex, pair, R_ARG } from "./invocation-fixture.ts";
import { BODY, H, P, PIN } from "./publication-fixture.ts";
import { choiceOf, pairValue, selectionOf } from "./root-fixture.ts";
import { ar, tx } from "./hand.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS, BIND as WINDOW_BIND, RESTRICT } from "./restrictions-helpers.ts";

const items = (r: RunCallsResult) => Array.from({ length: traceEntries(r.diagnostic!) }, (_, i) => hex(traceBytes(r.diagnostic!, i)));
const want = (c: State, d: State, sel: (0 | 1)[] = [0, 1], bind: "CD" | "CC" = "CD") => derive({ level: "answer", bind, sel, c, d });
const pairOf = (c: State, d: State, o: { sel?: (0 | 1)[]; bind?: "CD" | "CC"; deny?: (d: Decision) => boolean } = {}) =>
  runPairCase({ level: "answer", bind: o.bind ?? "CD", sel: o.sel ?? [0, 1], c, d }, o.deny === undefined ? {} : { deny: o.deny });

describe("probes: binding and the execution decision", () => {
  test("probe bind once: Pair asks eleven decisions and emits one root", () => {
    const meter = new CallWork();
    const { seen } = runPairCase({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 }, { meter });
    assert.equal(seen.length, 11);
    assert.deepEqual([meter.root.bindings, meter.root.roots], [1, 1]);
  });
  test("probe recordCalls: the execution decision carries it and denying it alone refuses at the root", () => {
    const { seen } = pairOf(2, 2);
    assert.equal((seen[0] as { recordCalls?: unknown }).recordCalls, true);
    const denied = pairOf(2, 2, { deny: (d) => d.kind === "execution" && d.recordCalls === true });
    assert.equal(denied.r.outcome.ok, false);
    assert.equal(denied.r.diagnostic, null);
  });
  test("probe inspection keeps publications, batch and recordCalls", () => {
    const r = runCallsFor(selectionOf(hex(H), [hex(P)], [choiceOf([0n], BODY.KP, PIN.P)]), [["r", pairValue(R_ARG)]], ["keep"], [], "replay", true, null,
      [], [], [], () => true, new CallWork());
    assert.ok(r.outcome.ok);
    const d = runDecision(r.outcome.run, 0);
    assert.ok(d.kind === "execution");
    assert.equal(d.batch, true);
    assert.equal(d.recordCalls, true);
    assert.equal(d.level, "replay");
    assert.equal(d.publications?.length, 1);
    assert.deepEqual(d.publications![0]!.path, [0n]);
  });
  test("probe idle denial: denying the argument flow at 1/2 refuses even when only left is selected", () => {
    const r = pairOf(2, 2, { sel: [0], deny: (d) => d.kind === "argument" && d.path.length === 1 && d.path[0] === 1 && d.ordinal === 2 });
    assert.deepEqual([r.r.outcome.ok, r.r.outcome.ok ? null : r.r.outcome.site], [false, [["instructions", 1], ["instructions", 2]]]);
    assert.deepEqual(r.log, []);
  });
  test("probe restriction order: Window's root is the same for restrictions given and reversed", () => {
    const run = (rs: typeof RESTRICT) => runCallsFor(selectionOf(WINDOW, [PARENT, COMPARE]), ARGS(), ["original", "limited"], [], "replay", false, null,
      fiveTable(five(), []), WINDOW_BIND, rs, () => true, new CallWork());
    const a = run(RESTRICT);
    const b = run(RESTRICT.slice().reverse());
    assert.equal(hex(rootBindingBytes(traceRoot(b.diagnostic!))), hex(rootBindingBytes(traceRoot(a.diagnostic!))));
    assert.deepEqual(items(b), items(a));
  });
});

describe("probes: what is recorded", () => {
  test("probe entry at execution: a withheld body leaves one entry and no Echo", () => {
    assert.deepEqual(items(pairOf(0, 2).r), want(0, 2).entries.map((e) => e.item));
  });
  test("probe refusal keeps the prefix: completed siblings and the refusing branch stay", () => {
    const r = pairOf(2, 0).r;
    assert.equal(r.outcome.ok, false);
    assert.deepEqual(items(r), want(2, 0).entries.map((e) => e.item));
    assert.equal(items(r).length, 3);
  });
  test("probe stop at the refusal: nothing is entered or asked after it", () => {
    const { r, log } = pairOf(0, 2);
    assert.equal(items(r).length, 1);
    assert.ok(!log.some((x) => x.route === "D"));
  });
  test("probe sites stay distinct: two sites of one import with equal arguments are two entries", () => {
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const CHILD = clean(program({ params: [decl.param("r", "relation", T)], outputs: [decl.out("o", T, opd("r"))] }));
    const P2 = clean(program({
      params: [decl.param("r", "relation", T)],
      imports: [imp("c", sha(CHILD), iface([decl.param("r", "relation", T)], [], [port("o", T)]))],
      instructions: [decl.ins("a", call("c", [arg("r", "relation", opd("r"))], [], ["o"])), decl.ins("b", call("c", [arg("r", "relation", opd("r"))], [], ["o"]))],
      outputs: [decl.out("x", T, opd("a", "o")), decl.out("y", T, opd("b", "o"))],
    }));
    const r = runCallsFor(selectionOf(P2, [CHILD]), [["r", pairValue(R_ARG)]], ["x", "y"], [], "answer", false, null, [], [], [], () => true, new CallWork());
    const root = hex(rootBindingBytes(traceRoot(r.diagnostic!)));
    assert.deepEqual(items(r), [clean(callHex(sha(root), 0, [clean(R_ARG)])), clean(callHex(sha(root), 1, [clean(R_ARG)]))]);
  });
  test("probe answer reuse keeps entries: with both slots on C the four calls still occur", () => {
    const { r, log } = pairOf(2, 0, { bind: "CC" });
    assert.equal(log.filter((x) => x.kind === "answer").length, 1);
    assert.deepEqual(items(r), want(2, 0, [0, 1], "CC").entries.map((e) => e.item));
  });
});

describe("probes: the item", () => {
  test("probe parents and instructions: Pair's four items in state (2,1)", () => {
    assert.deepEqual(items(pairOf(2, 1).r), want(2, 1).entries.map((e) => e.item));
  });
  test("probe actual arguments: Echo receives {(x)} and ∅ in state 1, in parameter order", () => {
    const r = pairOf(1, 1, { sel: [0] }).r;
    const root = hex(rootBindingBytes(traceRoot(r.diagnostic!)));
    const scan = clean(callHex(sha(root), 0, [PAIR_X]));
    assert.deepEqual(items(r), [scan, clean(callHex(sha(scan), 2, [PAIR_X, PAIR_EMPTY]))]);
  });
  test("probe per-site arguments: the second Echo receives its own ∅ after the first received {(x)}", () => {
    const r = pairOf(2, 1).r;
    assert.ok(items(r)[3]!.endsWith(clean(PAIR_EMPTY)));
    assert.ok(items(r)[1]!.endsWith(clean(PAIR_X) + "") && !items(r)[1]!.endsWith(clean(PAIR_EMPTY)));
  });
});

describe("probes: comparison, inspection and outcomes", () => {
  const t = () => pairOf(2, 2).r.diagnostic!;
  const claim = (h: string) => {
    const d = decodeInvocation("call", unhex(h));
    assert.ok(d.ok);
    return d.identity;
  };
  test("probe compare counts: an equal claim compares every octet; a wrong parent stops at its first octet", () => {
    const m = new CallWork();
    const w = want(2, 2);
    assert.equal(compareCall(t(), 1, claim(w.entries[1]!.item), m), true);
    assert.equal(compareCall(t(), 1, claim(clean(callHex(sha(w.entries[2]!.item), 2, [PAIR_X, PAIR_X]))), m), false);
    const first = [...unhex(w.entries[1]!.item)].findIndex((b, i) => b !== unhex(clean(callHex(sha(w.entries[2]!.item), 2, [PAIR_X, PAIR_X])))[i]);
    assert.equal(m.comparedOctets, 160 + first + 1);
  });
  test("probe last octet: a claim differing only in its last octet is unequal", () => {
    const w = want(2, 2);
    const h = w.entries[1]!.item;
    const last = h.slice(0, -2) + (h.slice(-2) === "00" ? "01" : "00");
    assert.equal(compareCall(t(), 1, claim(last)), false);
  });
  test("probe no search: a claim equal to another entry is unequal at this position", () => {
    const w = want(2, 2);
    assert.equal(compareCall(t(), 3, claim(w.entries[1]!.item)), false);
  });
  test("probe owned bytes: inspection gives copies", () => {
    const tr = t();
    traceBytes(tr, 0).fill(0);
    assert.equal(hex(traceBytes(tr, 0)), want(2, 2).entries[0]!.item);
  });
  test("probe Answer exposes no candidates; Basis exposes Candidates and says so", () => {
    const run = (level: "answer" | "basis") => {
      const log: Logged[] = [];
      const a = arm();
      return runCallsFor(directSelection(SCAN, [ECHO16]), [["keys", KEYS()]], ["repeated"], ["original"], level, false, null,
        [ctxColumn("C", 2, catalogStore("C", 2), log, a)], [["catalog", [0]]], [], decider(a).decide, new CallWork());
    };
    const ans = run("answer");
    assert.ok(ans.outcome.ok);
    assert.equal(observationForm(ans.outcome.observation), "answer");
    const basis = run("basis");
    assert.ok(basis.outcome.ok);
    assert.equal(observationForm(basis.outcome.observation), "candidates");
    assert.equal(runObserved(basis.outcome.run).level, "candidates");
  });
  test("probe outcome fields: a refusal has no run, a success no diagnostic, a binding refusal no trace", () => {
    const refused = pairOf(0, 2).r;
    assert.deepEqual(Object.keys(refused.outcome).sort(), ["observation", "ok", "reason", "site"]);
    const ok = pairOf(2, 2).r;
    assert.deepEqual(Object.keys(ok.outcome).sort(), ["observation", "ok", "run"]);
    assert.deepEqual(Object.keys(ok).sort(), ["diagnostic", "outcome"]);
    const binding = pairOf(2, 2, { deny: (d) => d.kind === "slot" }).r;
    assert.equal(binding.diagnostic, null);
  });
});

describe("probes: work", () => {
  const limited = (total: number) => {
    const meter = new CallWork();
    const log: Logged[] = [];
    let thrown: unknown = null;
    try {
      runCallsFor(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left", "right"], [], "answer", false, null,
        [ctxColumn("C", 2, catalogStore("C", 2), log, arm()), ctxColumn("D", 2, catalogStore("D", 2), log, arm())], [["a", [0]], ["b", [1]]], [], () => true,
        meter, { octets: 16_777_216, arguments: 64, pairLevels: 128, pairNodes: 65_536, argumentNodes: 262_144, total });
    } catch (e) {
      thrown = e;
    }
    return { meter, log, thrown };
  };
  test("probe aggregate: 543 stops at the last Echo, across both branches", () => {
    const s = limited(543);
    assert.ok(s.thrown !== null);
    assert.deepEqual([s.meter.attempts, s.meter.items], [4, 3]);
  });
  test("probe charge before entry: a first child that cannot fit is never run", () => {
    const s = limited(111);
    assert.ok(s.thrown !== null);
    assert.deepEqual(s.log, []);
  });
  test("probe shared argument: Echo(keys, keys) needs 12 nodes", () => {
    const TWICE = clean(program({
      params: [decl.param("keys", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))))],
      imports: [imp("echo", sha(ECHO16), iface([decl.param("first", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "06"))))),
        decl.param("second", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))))], [], [port("kept", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))))]))],
      instructions: [decl.ins("e", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("keys"))], [], ["kept"]))],
      outputs: [decl.out("o", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))), opd("e", "kept"))],
    }));
    assert.throws(() => runCallsFor(selectionOf(TWICE, [ECHO16]), [["keys", KEYS()]], ["o"], [], "answer", false, null, [], [], [], () => true, new CallWork(),
      { octets: 16_777_216, arguments: 64, pairLevels: 128, pairNodes: 65_536, argumentNodes: 11, total: 16_777_216 }));
  });
  const NUM = "01";
  const HEAVY = ar(intHex(1n << 8176n), intHex((1n << 8184n) + 1n));
  const CHILD = clean(program({ params: [decl.param("x", "value", NUM), decl.param("y", "value", NUM)], outputs: [decl.out("o", ar("0d", ar("0e", "80")), opd("v", "rows"))],
    instructions: [decl.ins("v", ar(tx("values"), ar("0e", "80"), ar(X.record())))] }));
  const caller = (pairs: readonly (readonly [string, string])[]) => clean(program({
    params: [decl.param("h", "value", NUM)],
    imports: [imp("child", sha(CHILD), iface([decl.param("x", "value", NUM), decl.param("y", "value", NUM)], [], [port("o", ar("0d", ar("0e", "80")))]))],
    instructions: pairs.map(([a, b], i) => decl.ins(`s${i}`, call("child", [arg("x", "value", a), arg("y", "value", b)], [], ["o"]))),
    outputs: pairs.map((_, i) => decl.out(`o${i}`, ar("0d", ar("0e", "80")), opd(`s${i}`, "o"))),
  }));
  const fr = (pairs: readonly (readonly [string, string])[]) => runCallsFor(selectionOf(caller(pairs), [CHILD]), [["h", pairValue(pair(NUM, HEAVY))]],
    pairs.map((_, i) => `o${i}`), [], "answer", false, null, [], [], [], () => true, new CallWork());
  test("probe fractions per item: the heavy Number twice in one item crosses", () => {
    assert.throws(() => fr([[X.param("h"), X.param("h")]]), /fraction/);
  });
  test("probe fractions fresh per sibling: the heavy Number in each of two items fits", () => {
    const r = fr([[X.param("h"), X.literal(NUM, ar("01", "01"))], [X.param("h"), X.literal(NUM, ar("01", "01"))]]);
    assert.ok(r.outcome.ok);
  });
  test("probe Number guard: newly adjacent Numbers in a filtered argument stop the entry", () => {
    const ROW = ar("0e", ar(ar(tx("n"), NUM), ar(tx("z"), "00")));
    const ST = ar("0d", ROW);
    const C2 = clean(program({ params: [decl.param("r", "relation", ST)], outputs: [decl.out("o", ST, opd("r"))] }));
    const P3 = clean(program({
      params: [decl.param("r", "relation", ST)],
      imports: [imp("child", sha(C2), iface([decl.param("r", "relation", ST)], [], [port("o", ST)]))],
      instructions: [decl.ins("f", I_.where(opd("r"), X.field(X.row, "z"))), decl.ins("c", call("child", [arg("r", "relation", opd("f", "rows"))], [], ["o"]))],
      outputs: [decl.out("o", ST, opd("c", "o"))],
    }));
    const rows = ar(
      ar(ar(intHex(1n), intHex(1n << 8184n)), "f5"),
      ar(ar("01", "01"), "f4"),
      ar(ar(intHex(1n << 8192n), "01"), "f5"),
    );
    assert.throws(() => runCallsFor(selectionOf(P3, [C2]), [["r", pairValue(pair(ST, rows))]], ["o"], [], "answer", false, null, [], [], [], () => true,
      new CallWork()), /Number comparison exceeds/);
  });
});

function intHex(z: bigint): string {
  const a = z;
  if (a < 1n << 64n) {
    const h = a.toString(16);
    if (a < 24n) return a.toString(16).padStart(2, "0");
    const w = a < 0x100n ? 1 : a < 0x10000n ? 2 : a < 0x100000000n ? 4 : 8;
    return (24 + Math.log2(w)).toString(16).padStart(2, "0") + h.padStart(2 * w, "0");
  }
  let m = a.toString(16);
  if (m.length % 2) m = `0${m}`;
  const n = m.length / 2;
  const head = n < 24 ? (0x40 | n).toString(16) : n < 256 ? "58" + n.toString(16).padStart(2, "0") : "59" + n.toString(16).padStart(4, "0");
  return "c2" + head + m;
}
