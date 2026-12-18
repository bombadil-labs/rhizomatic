// Slice 4.8 (docs/alg2/4-8-calls.md), evidence 5: the per-item and aggregate call allowances fitted
// and crossed, stops in a first child, a grandchild and a later sibling with the exact prefix of
// work and callbacks, repeated Values, shared types, fraction work across two arguments and across
// siblings, a filtered Set with newly adjacent Numbers, and growth with repetitions. Every size
// is worked out by hand from 13 §3 and 05 §1: a call item is 28 envelope octets, 34 for the parent,
// the instruction head, the argument array head and its pairs; [T, {(x)}] is 48 octets and [T, ∅]
// 13, so Scan's item is 112 and Echo's 125 or 160. Expanded nodes: T is 3 (Set, record, Ref);
// {(x)} adds 3 (Set, row, Ref) and ∅ adds 1.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { decodeInvocation } from "../src/invocation.ts";
import { makeValue, type Value } from "../src/value.ts";
import { CALL_LIMITS, CallWork, runCalls, traceBytes, traceDigest, traceEntries, traceRoot, type CallLimits } from "../src/calls.ts";
import { rootBindingBytes } from "../src/root.ts";
import { loweredCalls } from "../src/internal/calls.ts";
import { PROGRAM_LIMITS } from "../src/internal/program.ts";
import {
  arm, bodyAt, catalogStore, clean, ctxColumn, derive, directSelection, ECHO16, exec, hex, KEYS, PAIR, PAIR_X, SCAN, sha, unhex, type Logged, type State,
} from "./entered-fixture.ts";
import { callHex, int, pair, rootHex } from "./invocation-fixture.ts";
import { ar, tx } from "./hand.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { decl, I_, I_T, opd, program, X } from "./policy-fixture.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";

const lim = (o: Partial<CallLimits>): CallLimits => loweredCalls({ ...CALL_LIMITS, ...o });
const answered = (log: readonly Logged[]) => log.filter((c) => c.kind === "answer").map((c) => `${c.route}:${c.arg === clean(bodyAt(c.route as "C", 2)) || c.arg === clean(bodyAt(c.route as "C", 1)) ? "body" : c.arg}`);

/** Pair with both outputs, C and D in the given states, under the given limits. */
function pair2(c: State, d: State, limits: CallLimits, meter = new CallWork()) {
  const log: Logged[] = [];
  const a = arm();
  let r: ReturnType<typeof exec> | null = null;
  let thrown: unknown = null;
  try {
    r = exec({
      selection: directSelection(PAIR, [SCAN, ECHO16]), answers: ["left", "right"],
      table: [ctxColumn("C", c, catalogStore("C", c), log, a), ctxColumn("D", d, catalogStore("D", d), log, a)], assignments: [["a", [0]], ["b", [1]]],
      meter, limits,
    });
  } catch (e) {
    thrown = e;
  }
  return { r, thrown, log, meter };
}

describe("Pair: 509 call octets at (2,1) and 544 at (2,2), fitted and crossed", () => {
  test("by hand", () => {
    const sum = (c: State, d: State) => derive({ level: "answer", bind: "CD", sel: [0, 1], c, d }).entries.reduce((n, e) => n + unhex(e.item).length, 0);
    assert.deepEqual([sum(2, 1), sum(2, 2)], [509, 544]);
  });
  for (const [c, d, total] of [[2, 1, 509], [2, 2, 544]] as const) {
    test(`(${c},${d}): total ${total} fits, ${total - 1} stops at [1,2] before its buffer`, () => {
      const fit = pair2(c, d, lim({ total }));
      assert.equal(fit.thrown, null);
      assert.ok(fit.r!.outcome.ok);
      assert.equal(fit.meter.writtenOctets, total);
      const stop = pair2(c, d, lim({ total: total - 1 }));
      assert.ok(stop.thrown instanceof ExecutionLimit);
      // Three items completed, the fourth attempted and sized up to the crossing, never written or hashed.
      assert.deepEqual([stop.meter.attempts, stop.meter.items, stop.meter.hashes, stop.meter.writtenOctets], [4, 3, 3, 384]);
      assert.ok(stop.meter.sizedOctets > 384 + (total - 1 - 384) && stop.meter.sizedOctets <= total);
      // Both body reads happened; nothing after the crossing entry.
      assert.deepEqual(answered(stop.log), ["C:body", "D:body"]);
    });
  }
  test("stops in a first child, a grandchild and a later sibling: the exact prefix of items and callbacks", () => {
    // total 111: Scan at [0] crosses before Scan runs; no read at all.
    const first = pair2(2, 2, lim({ total: 111 }));
    assert.ok(first.thrown instanceof ExecutionLimit);
    assert.deepEqual([first.meter.attempts, first.meter.items, first.log.length], [1, 0, 0]);
    assert.equal(first.meter.root.program.toJSON().steps, 0);
    // total 271: [0] fits (112), its read happens, [0,2] (160) crosses.
    const grand = pair2(2, 2, lim({ total: 271 }));
    assert.ok(grand.thrown instanceof ExecutionLimit);
    assert.deepEqual([grand.meter.attempts, grand.meter.items, grand.meter.writtenOctets], [2, 1, 112]);
    assert.deepEqual(answered(grand.log), ["C:body"]);
    // total 383: the left branch completes (272), [1] (112) crosses; D is never asked.
    const later = pair2(2, 2, lim({ total: 383 }));
    assert.ok(later.thrown instanceof ExecutionLimit);
    assert.deepEqual([later.meter.attempts, later.meter.items, later.meter.writtenOctets], [3, 2, 272]);
    assert.deepEqual(answered(later.log), ["C:body"]);
    assert.ok(!later.log.some((x) => x.route === "D"));
  });
  test("an earlier semantic refusal still decides: C withheld refuses at 0/0 under a total that only fits [0]", () => {
    const r = pair2(0, 2, lim({ total: 112 }));
    assert.equal(r.thrown, null);
    assert.ok(!r.r!.outcome.ok);
    assert.deepEqual(r.r!.outcome.site, [["instructions", 0], ["instructions", 0]]);
    assert.equal(traceEntries(r.r!.diagnostic!), 1);
  });
  test("per item: octets 160 fits Echo with {(x)}, 159 crosses it but not Scan; arguments 2 fits, 1 crosses at Echo", () => {
    assert.equal(pair2(2, 2, lim({ octets: 160 })).thrown, null);
    const s = pair2(2, 2, lim({ octets: 159 }));
    assert.ok(s.thrown instanceof ExecutionLimit);
    assert.deepEqual([s.meter.attempts, s.meter.items], [2, 1]);
    assert.equal(pair2(2, 1, lim({ octets: 160, arguments: 2 })).thrown, null);
    const a = pair2(2, 2, lim({ arguments: 1 }));
    assert.ok(a.thrown instanceof ExecutionLimit);
    assert.deepEqual([a.meter.attempts, a.meter.items, a.meter.arguments], [2, 1, 1]);
  });
  test("per pair and per item nodes and levels: 6 nodes for {(x)}, 4 for ∅, 3 type levels", () => {
    const fits = pair2(2, 1, lim({ pairNodes: 6, argumentNodes: 12, pairLevels: 3 }));
    assert.equal(fits.thrown, null);
    // Scan: 6; Echo in 2: 12; Scan: 6; Echo in 1: 10.
    assert.deepEqual([fits.meter.arguments, fits.meter.argumentNodes], [6, 6 + 12 + 6 + 10]);
    for (const o of [{ pairNodes: 5 }, { pairLevels: 2 }]) {
      const s = pair2(2, 2, lim(o));
      assert.ok(s.thrown instanceof ExecutionLimit, JSON.stringify(o));
      assert.deepEqual([s.meter.attempts, s.meter.items], [1, 0]);
    }
    const n = pair2(2, 2, lim({ argumentNodes: 11 }));
    assert.ok(n.thrown instanceof ExecutionLimit);
    assert.deepEqual([n.meter.attempts, n.meter.items, n.meter.argumentNodes], [2, 1, 6 + 6]);
  });
  test("the declared instance limit of 256 includes the root: Pair has five", () => {
    const run = (instances: number) => {
      try {
        exec({
          selection: directSelection(PAIR, [SCAN, ECHO16]), answers: ["left", "right"], table: [ctxColumn("C", 2, catalogStore("C", 2), [], arm()),
            ctxColumn("D", 2, catalogStore("D", 2), [], arm())], assignments: [["a", [0]], ["b", [1]]], programLimits: { ...PROGRAM_LIMITS, instances },
        });
        return "ok";
      } catch (e) {
        return e instanceof ExecutionLimit ? "limit" : String(e);
      }
    };
    assert.deepEqual([run(5), run(4)], ["ok", "limit"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Repeated Values, shared types, fractions and the Number guard

const NUM = "01";
/**
 * 2^8176 / (2^8184 + 1): numerator and denominator of 1,023 and 1,024 octets, 1,047,552 fraction
 * units of the 1,048,576 a fresh item allows; 1/1 costs one more. One appearance fits, two cross.
 */
const HEAVY = ar(int(1n << 8176n), int((1n << 8184n) + 1n));
const LIGHT = ar("01", "01");
const HEAVY_UNITS = 1023 * 1024;
/** A child with two Number parameters and one relation, returning the relation. */
const TWO_NUM_CHILD = clean(program({
  params: [decl.param("x", "value", NUM), decl.param("y", "value", NUM), decl.param("r", "relation", I_T)],
  outputs: [decl.out("o", I_T, opd("r"))],
}));
const TWO_NUM_IFACE = iface([decl.param("x", "value", NUM), decl.param("y", "value", NUM), decl.param("r", "relation", I_T)], [], [port("o", I_T)]);
/** A parent with the heavy Number as its parameter h, calling the child once per site with y = h or the literal 1. */
const caller = (sites: readonly (readonly ["h", "h" | "1"])[]) => clean(program({
  params: [decl.param("h", "value", NUM), decl.param("keys", "relation", I_T)],
  imports: [imp("child", sha(TWO_NUM_CHILD), TWO_NUM_IFACE)],
  instructions: sites.map(([, y], i) => decl.ins(`s${i}`, call("child",
    [arg("x", "value", X.param("h")), arg("y", "value", y === "h" ? X.param("h") : X.literal(NUM, LIGHT)), arg("r", "relation", opd("keys"))], [], ["o"]))),
  outputs: sites.map((_, i) => decl.out(`o${i}`, I_T, opd(`s${i}`, "o"))),
}));
const callerRun = (sites: readonly (readonly ["h", "h" | "1"])[], meter = new CallWork(), limits = CALL_LIMITS) => {
  const p = caller(sites);
  return exec({
    selection: selectionOf(p, [TWO_NUM_CHILD]), args: [["h", pairValue(pair(NUM, HEAVY))], ["keys", KEYS()]], answers: sites.map((_, i) => `o${i}`), meter, limits,
  });
};

describe("fractions, repeated Values and shared types", () => {
  test("fraction work across two arguments, then across siblings: one heavy and one light fit an item; the heavy twice crosses; siblings each start fresh", () => {
    const m = new CallWork();
    const one = callerRun([["h", "1"]], m);
    assert.ok(one.outcome.ok);
    assert.equal(m.root.fractions, HEAVY_UNITS);
    assert.equal(m.fractions, HEAVY_UNITS + 1);
    const want = clean(callHex(sha(rootBindingBytes(traceRoot(one.diagnostic!))), 0, [pair(NUM, HEAVY), pair(NUM, LIGHT), PAIR_X]));
    assert.equal(hex(traceBytes(one.diagnostic!, 0)), want);
    assert.ok(decodeInvocation("call", traceBytes(one.diagnostic!, 0)).ok, "a fresh reader accepts it");
    // The same Value at two positions is charged twice and crosses the item's budget, though the root fits.
    const two = new CallWork();
    assert.throws(() => callerRun([["h", "h"]], two), /fraction/);
    assert.deepEqual([two.root.roots, two.attempts, two.items, two.hashes, two.writtenOctets], [1, 1, 0, 0, 0]);
    // The crossing charge is refused before it is spent: only the first appearance is in the meter.
    assert.equal(two.fractions, HEAVY_UNITS);
    const siblings = new CallWork();
    const s = callerRun([["h", "1"], ["h", "1"]], siblings);
    assert.ok(s.outcome.ok);
    assert.deepEqual([siblings.items, siblings.fractions], [2, 2 * (HEAVY_UNITS + 1)]);
  });

  test("a repeated Value is charged at every appearance: Echo(keys, keys) costs two full pairs", () => {
    const TWICE = clean(program({
      params: [decl.param("keys", "relation", I_T)],
      imports: [imp("echo", sha(ECHO16), iface([decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)], [], [port("kept", I_T)]))],
      instructions: [decl.ins("e", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("keys"))], [], ["kept"]))],
      outputs: [decl.out("o", I_T, opd("e", "kept"))],
    }));
    const m = new CallWork();
    const r = exec({ selection: selectionOf(TWICE, [ECHO16]), answers: ["o"], meter: m, limits: lim({ octets: 160, argumentNodes: 12 }) });
    assert.ok(r.outcome.ok);
    assert.deepEqual([m.arguments, m.argumentNodes, m.writtenOctets], [2, 12, 160]);
    assert.throws(() => exec({ selection: selectionOf(TWICE, [ECHO16]), answers: ["o"], limits: lim({ octets: 159 }) }), ExecutionLimit);
    assert.throws(() => exec({ selection: selectionOf(TWICE, [ECHO16]), answers: ["o"], limits: lim({ argumentNodes: 11 }) }), ExecutionLimit);
  });

  test("the Number guard on a filtered argument: newly adjacent Numbers beyond the width limit stop; a near case fits", () => {
    const ROW = ar("0e", ar(ar(tx("n"), NUM), ar(tx("z"), "00")));
    const ST = ar("0d", ROW);
    const CHILD = clean(program({ params: [decl.param("r", "relation", ST)], outputs: [decl.out("o", ST, opd("r"))] }));
    const PARENT = clean(program({
      params: [decl.param("r", "relation", ST)],
      imports: [imp("child", sha(CHILD), iface([decl.param("r", "relation", ST)], [], [port("o", ST)]))],
      instructions: [decl.ins("f", I_.where(opd("r"), X.field(X.row, "z"))), decl.ins("c", call("child", [arg("r", "relation", opd("f", "rows"))], [], ["o"]))],
      outputs: [decl.out("o", ST, opd("c", "o"))],
    }));
    const rows = (bigNumerator: bigint): Value => {
      const v = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }], ["z", { kind: "bool" }]] } }, [
        [["n", { kind: "number", numerator: 1n, denominator: 1n << 8184n }], ["z", { kind: "bool", value: true }]],
        [["n", { kind: "number", numerator: 1n, denominator: 1n }], ["z", { kind: "bool", value: false }]],
        [["n", { kind: "number", numerator: bigNumerator, denominator: 1n }], ["z", { kind: "bool", value: true }]],
      ]);
      assert.ok(v.ok);
      return v.value;
    };
    const near = exec({ selection: selectionOf(PARENT, [CHILD]), args: [["r", rows(1n << 8184n)]], answers: ["o"] });
    assert.ok(near.outcome.ok);
    assert.ok(decodeInvocation("call", traceBytes(near.diagnostic!, 0)).ok);
    // The root holds all three rows, whose neighbours compare cheaply with 1; only the child's argument crosses.
    const m = new CallWork();
    assert.throws(() => exec({ selection: selectionOf(PARENT, [CHILD]), args: [["r", rows(1n << 8192n)]], answers: ["o"], meter: m }), /Number comparison exceeds/);
    assert.deepEqual([m.root.roots, m.attempts, m.items, m.writtenOctets], [1, 1, 0, 0]);
    assert.ok(m.value.comparisons >= 1);
  });

  test("growth with repetitions: k sites of Echo cost k items, k × 160 octets and linear typed work", () => {
    const at = (k: number) => {
      const P = clean(program({
        params: [decl.param("keys", "relation", I_T)],
        imports: [imp("echo", sha(ECHO16), iface([decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)], [], [port("kept", I_T)]))],
        instructions: Array.from({ length: k }, (_, i) => decl.ins(`e${i}`, call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("keys"))], [], ["kept"]))),
        outputs: Array.from({ length: k }, (_, i) => decl.out(`o${i}`, I_T, opd(`e${i}`, "kept"))),
      }));
      const m = new CallWork();
      const r = exec({ selection: selectionOf(P, [ECHO16]), answers: Array.from({ length: k }, (_, i) => `o${i}`), meter: m });
      assert.ok(r.outcome.ok);
      return m;
    };
    const ms = [1, 2, 4, 8, 16, 32].map(at);
    ms.forEach((m, i) => {
      const k = 2 ** i;
      // Instruction ordinals from 24 take a two-octet head.
      const extra = Math.max(0, k - 24);
      assert.deepEqual([m.attempts, m.items, m.arguments, m.argumentNodes, m.writtenOctets, m.hashedOctets], [k, k, 2 * k, 12 * k, 160 * k + extra, 160 * k + extra]);
      const nodes = (w: CallWork) => w.value.toJSON().typeNodes + w.value.toJSON().valueNodes;
      assert.equal(nodes(m), nodes(ms[0]!) * k);
    });
  });
});

// Cross both single-octet CBOR boundaries in the same call. Only the final site is demanded.
test("runCalls at sites 23 and 24 with 23, 24 and 64 arguments", () => {
  for (const n of [23, 24, 64]) {
    const params = Array.from({ length: n }, (_, i) => decl.param(`p${i}`, "relation", I_T));
    const child = clean(program({ params, outputs: [decl.out("out", I_T, opd(`p${n - 1}`))] }));
    const args = params.map((_, i) => arg(`p${i}`, "relation", opd("keys")));
    for (const pos of [23, 24]) {
      const parent = clean(program({
        params: [decl.param("keys", "relation", I_T)],
        imports: [imp("child", sha(child), iface(params, [], [port("out", I_T)]))],
        instructions: Array.from({ length: pos + 1 }, (_, i) => decl.ins(`c${i}`, call("child", args, [], ["out"]))),
        outputs: [decl.out("answer", I_T, opd(`c${pos}`, "out"))],
      }));
      const root = rootHex({ pin: sha(parent), publications: [], args: [PAIR_X], outputs: [0], candidates: [],
        level: "replay", at: null, batch: true, slots: [], restrictions: [] });
      const item = callHex(sha(root), pos, params.map(() => PAIR_X));
      const m = new CallWork();
      const r = runCalls(selectionOf(parent, [child]), [["keys", KEYS()]], ["answer"], [], "replay", true, null, [], [], [], () => true, m);
      assert.ok(r.outcome.ok && r.diagnostic);
      assert.deepEqual([traceEntries(r.diagnostic), m.arguments, m.writtenOctets], [1, n, 64 + 48 * n + Number(pos >= 24) + Number(n >= 24)]);
      assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic))), clean(root));
      const bytes = traceBytes(r.diagnostic, 0);
      assert.equal(hex(bytes), clean(item));
      assert.ok(decodeInvocation("call", bytes, traceDigest(r.diagnostic, 0)).ok);
    }
  }
});
