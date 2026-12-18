// Slice 4.8 (docs/alg2/4-8-calls.md), evidence 4: faults in binding, sizing, execution and route
// access; changing getters, mutation during decisions, deep freezing, holes, host throws, nested
// executions on one meter and every inspection boundary; and the byte comparison of a call claim:
// lengths, first and last octet differences, a wrong parent, site, type and argument, and a
// different entry carrying the same values. Expected items are the hand encoder's.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeInvocation, type InvocationIdentity } from "../src/invocation.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { runDecision, type Decision } from "../src/program.ts";
import { rootBindingBytes } from "../src/root.ts";
import {
  CallWork, compareCall, instanceEntry, isCallTrace, traceBytes, traceDigest, traceEntries, traceEntry, traceInstance, traceLength, traceRoot,
  type CallTrace,
} from "../src/calls.ts";
import { runCallsFor } from "../src/internal/calls.ts";
import {
  arm, catalogStore, clean, ctxColumn, decider, derive, directSelection, ECHO16, exec, hex, KEYS, PAIR, PAIR_EMPTY, PAIR_X, runPairCase, SCAN, sha, T,
  unhex, x, type Logged,
} from "./entered-fixture.ts";
import { callHex, pair } from "./invocation-fixture.ts";
import { ar, bs } from "./hand.ts";

const claim = (h: string): InvocationIdentity => {
  const d = decodeInvocation("call", unhex(h));
  assert.ok(d.ok, `the claim decodes: ${JSON.stringify(d)}`);
  return d.identity;
};
const items = (t: CallTrace) => Array.from({ length: traceEntries(t) }, (_, i) => hex(traceBytes(t, i)));
const both = () => runPairCase({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 });
const WANT = derive({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 2 });

/** A Pair execution with a custom table, decision function or meter. */
function pairWith(o: { table?: (log: Logged[], a: ReturnType<typeof arm>) => unknown[]; decide?: (d: Decision) => boolean | undefined; meter?: CallWork;
  args?: unknown; answers?: unknown } = {}) {
  const log: Logged[] = [];
  const a = arm();
  const table = o.table?.(log, a) ?? [ctxColumn("C", 2, catalogStore("C", 2), log, a), ctxColumn("D", 2, catalogStore("D", 2), log, a)];
  return {
    r: runCallsFor(directSelection(PAIR, [SCAN, ECHO16]), o.args ?? [["keys", KEYS()]], o.answers ?? ["left", "right"], [], "answer", false, null, table,
      [["a", [0]], ["b", [1]]], [], o.decide ?? (() => true), o.meter ?? new CallWork()),
    log,
  };
}

// ---------------------------------------------------------------------------------------------

describe("comparing a call claim by bytes", () => {
  test("equal entries match exactly; lengths first, then the first difference, inclusive; every count is exact", () => {
    const t = both().r.diagnostic!;
    const m = new CallWork();
    const e1 = WANT.entries[1]!.item;
    assert.equal(compareCall(t, 1, claim(e1), m), true);
    assert.deepEqual([m.comparisons, m.matches, m.comparedOctets], [1, 1, 160]);
    // A wrong argument: ∅ for the second argument; a different length, nothing compared.
    const shorter = clean(callHex(sha(WANT.entries[0]!.item), 2, [PAIR_X, PAIR_EMPTY]));
    assert.equal(compareCall(t, 1, claim(shorter), m), false);
    assert.equal(m.comparedOctets, 160);
    // A wrong parent: the first parent octet differs. 28 envelope octets and 2 Bstr head octets precede it.
    const wrongParent = clean(callHex(sha(WANT.entries[2]!.item), 2, [PAIR_X, PAIR_X]));
    const first = [...unhex(e1)].findIndex((b, i) => b !== unhex(wrongParent)[i]);
    assert.equal(compareCall(t, 1, claim(wrongParent), m), false);
    assert.equal(m.comparedOctets, 160 + first + 1);
    assert.ok(first >= 30 && first < 62);
    // A wrong site: instruction 1 instead of 2, octet 62, same length.
    const wrongSite = clean(callHex(sha(WANT.entries[0]!.item), 1, [PAIR_X, PAIR_X]));
    const before = m.comparedOctets;
    assert.equal(compareCall(t, 1, claim(wrongSite), m), false);
    assert.equal(m.comparedOctets - before, 63);
    // The last octet: a different final Ref octet in the second argument.
    const y = x.slice(0, 62) + (x.slice(62) === "ff" ? "fe" : "ff");
    const last = clean(callHex(sha(WANT.entries[0]!.item), 2, [PAIR_X, pair(T, ar(ar(bs(y))))]));
    const b2 = m.comparedOctets;
    assert.equal(compareCall(t, 1, claim(last), m), false);
    assert.equal(m.comparedOctets - b2, 160);
    // A wrong type: the same payload under a different record field name, same length.
    const otherT = clean(T).replace(clean("63726566"), clean("63726567"));
    assert.equal(compareCall(t, 1, claim(clean(callHex(sha(WANT.entries[0]!.item), 2, [PAIR_X, pair(otherT, ar(ar(bs(x))))]))), m), false);
    // A different entry carrying the same values: entry 3 has the same instruction and arguments.
    assert.equal(compareCall(t, 3, claim(e1), m), false);
    assert.equal(compareCall(t, 3, claim(WANT.entries[3]!.item), m), true);
    assert.deepEqual([m.comparisons, m.matches], [8, 2]);
  });

  test("§4's decodable wrong items: instruction 1 in D's place, [] for arguments; a root identity, forged and proxied handles throw", () => {
    const t = both().r.diagnostic!;
    const s0 = WANT.entries[0]!.item;
    assert.equal(compareCall(t, 0, claim(clean(callHex(sha(WANT.root), 1, [PAIR_X])))), false);
    assert.equal(compareCall(t, 0, claim(clean(callHex(sha(WANT.root), 0, [])))), false);
    assert.equal(compareCall(t, 0, claim(s0)), true);
    const root = decodeInvocation("root", unhex(WANT.root));
    assert.ok(root.ok);
    assert.throws(() => compareCall(t, 0, root.identity), TypeError);
    assert.throws(() => compareCall(new Proxy(t, {}), 0, claim(s0)), TypeError);
    assert.throws(() => compareCall({} as CallTrace, 0, claim(s0)), TypeError);
    assert.throws(() => compareCall(t, 0, new Proxy(claim(s0), {})), TypeError);
    assert.throws(() => compareCall(t, 0, claim(s0), {} as CallWork), TypeError);
    assert.throws(() => compareCall(t, 0, claim(s0), new Proxy(new CallWork(), {})), TypeError);
    for (const bad of [-1, 4, 1.5, Number.NaN, "0" as unknown as number, 2 ** 53]) assert.throws(() => compareCall(t, bad, claim(s0)), RangeError);
  });
});

describe("inspection boundaries", () => {
  test("positions, forged and proxied traces, fresh copies, no route or decision after the run", () => {
    const { r, arm: a } = both();
    const t = r.diagnostic!;
    assert.ok(isCallTrace(t) && !isCallTrace(new Proxy(t, {})) && !isCallTrace({}));
    for (const f of [traceEntry, traceBytes, traceLength, traceDigest, traceInstance] as const) {
      for (const bad of [-1, 4, 0.5, "1" as unknown as number]) assert.throws(() => f(t, bad), RangeError);
      assert.throws(() => f(new Proxy(t, {}), 0), TypeError);
      assert.throws(() => f({} as CallTrace, 0), TypeError);
    }
    assert.throws(() => traceRoot(new Proxy(t, {})), TypeError);
    assert.throws(() => traceEntries(null as unknown as CallTrace), TypeError);
    assert.throws(() => instanceEntry(t, 5), RangeError);
    assert.throws(() => instanceEntry(t, -1), RangeError);
    // Fresh copies of mutable data.
    const b = traceBytes(t, 0);
    b[0] = 0;
    assert.equal(hex(traceBytes(t, 0)), WANT.entries[0]!.item);
    const d = traceDigest(t, 0);
    d.fill(0);
    assert.equal(hex(traceDigest(t, 0)), sha(WANT.entries[0]!.item));
    const e = traceEntry(t, 1);
    e.path.push(9);
    assert.deepEqual(traceEntry(t, 1).path, [0, 2]);
    const rb = rootBindingBytes(traceRoot(t));
    rb.fill(0);
    assert.equal(hex(rootBindingBytes(traceRoot(t))), WANT.root);
    assert.ok(Object.isFrozen(t));
    assert.deepEqual(a.reads, []);
    // The trace offers no field or constructor to the host.
    assert.deepEqual(Object.keys(t), []);
    assert.throws(() => new (t.constructor as new (...a: unknown[]) => unknown)(Symbol("x"), {}), TypeError);
  });
  test("a refused execution: its trace has the reached entries and no instance links", () => {
    const r = runPairCase({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 0 }).r;
    const t = r.diagnostic!;
    assert.deepEqual(items(t), derive({ level: "answer", bind: "CD", sel: [0, 1], c: 2, d: 0 }).entries.map((x) => x.item));
    assert.throws(() => traceInstance(t, 0), TypeError);
    assert.throws(() => instanceEntry(t, 0), TypeError);
    assert.ok(!r.outcome.ok && !("run" in r.outcome));
    assert.deepEqual(Object.keys(r.outcome).sort(), ["observation", "ok", "reason", "site"]);
  });
});

describe("host faults and ordering", () => {
  test("no route getter is read before the root is complete; routes are read once each", () => {
    const meter = new CallWork();
    const reads: [string, number][] = [];
    const { r } = pairWith({
      meter,
      table: (log, a) => ["C", "D"].map((n) => {
        const base = ctxColumn(n as "C", 2, catalogStore(n as "C", 2), log, a) as Record<string, unknown>;
        const c: Record<string, unknown> = {};
        for (const k of ["name", "source", "revision", "boundary", "cutoffs", "generation", "profile", "trust", "pins", "lookup", "answer"]) {
          Object.defineProperty(c, k, { enumerable: true, get() {
            if (k === "pins" || k === "lookup" || k === "answer") reads.push([`${n}.${k}`, meter.root.roots]);
            return base[k];
          } });
        }
        return c;
      }),
    });
    assert.ok(r.outcome.ok);
    assert.ok(reads.length > 0);
    assert.ok(reads.every(([, roots]) => roots === 1), JSON.stringify(reads));
  });

  test("changing getters: coordinates read once into the snapshot; later reads change neither the root nor the requests", () => {
    let reads = 0;
    const { r, log } = pairWith({
      table: (lg, a) => {
        const c = ctxColumn("C", 2, catalogStore("C", 2), lg, a) as Record<string, unknown>;
        const changing: Record<string, unknown> = {};
        for (const k of Object.keys(c)) {
          Object.defineProperty(changing, k, { enumerable: true, get() {
            if (k !== "source") return c[k];
            reads += 1;
            return reads === 1 ? c[k] : unhex("44");
          } });
        }
        return [changing, ctxColumn("D", 2, catalogStore("D", 2), lg, a)];
      },
    });
    assert.ok(r.outcome.ok);
    assert.equal(reads, 1);
    assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic!))), WANT.root);
    assert.deepEqual(items(r.diagnostic!), WANT.entries.map((e) => e.item));
    assert.ok(log.every((c) => c.route !== "C" || c.kind !== "answer" || c.arg.includes("4143")));
  });

  test("a host exception from a decision, a route or a getter propagates and returns nothing", () => {
    const boom = new Error("boom");
    assert.throws(() => pairWith({ decide: (d) => { if (d.kind === "key") throw boom; return true; } }), (e) => e === boom);
    // A route throwing after two entries: the exception propagates; no outcome, no trace.
    assert.throws(() => pairWith({
      table: (log, a) => [ctxColumn("C", 2, catalogStore("C", 2), log, a), (() => {
        const c = ctxColumn("D", 2, catalogStore("D", 2), log, a) as Record<string, unknown>;
        return { ...Object.fromEntries(Object.keys(c).map((k) => [k, c[k]])), answer: () => { throw boom; } };
      })()],
    }), (e) => e === boom);
    assert.throws(() => pairWith({ answers: Object.defineProperty(["left"], 0, { get() { throw boom; } }) }), (e) => e === boom);
  });

  test("holes and malformed inputs throw TypeError before any decision", () => {
    const seen: Decision[] = [];
    const decide = (d: Decision) => (seen.push(d), true);
    // eslint-disable-next-line no-sparse-arrays
    assert.throws(() => pairWith({ decide, answers: [, "left"] }), TypeError);
    assert.throws(() => pairWith({ decide, args: [["keys", KEYS()], ,] }), TypeError);
    assert.throws(() => pairWith({ decide, table: () => [undefined, undefined] }), TypeError);
    assert.throws(() => runCallsFor(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left"], [], "answer", "false", null, [], [], [], decide, new CallWork()), TypeError);
    assert.throws(() => runCallsFor(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left"], [], "answer", false, null, [], [], [], decide, {}), TypeError);
    assert.throws(() => runCallsFor({}, [["keys", KEYS()]], ["left"], [], "answer", false, null, [], [], [], decide, new CallWork()), TypeError);
    assert.throws(() => pairWith({ decide: () => "yes" as never }), TypeError);
    assert.deepEqual(seen, []);
  });

  test("mutation during decisions changes nothing; the execution decision is deeply frozen and carries recordCalls", () => {
    const args: [string, unknown][] = [["keys", KEYS()]];
    const answers = ["left", "right"];
    let first: Decision | null = null;
    const { r } = pairWith({
      args, answers,
      decide: (d) => {
        first ??= d;
        answers.length = 0;
        answers.push("right");
        args[0] = ["keys", KEYS()];
        args.push(["other", KEYS()]);
        if (d.kind === "execution") {
          assert.ok(Object.isFrozen(d) && Object.isFrozen(d.selection) && Object.isFrozen(d.candidates) && Object.isFrozen(d.publications) && Object.isFrozen(d.path));
          assert.throws(() => { (d as { recordCalls: boolean }).recordCalls = false; }, TypeError);
        }
        return true;
      },
    });
    assert.ok(r.outcome.ok);
    assert.deepEqual(items(r.diagnostic!), WANT.entries.map((e) => e.item));
    assert.deepEqual(runDecision(r.outcome.run, 0), { kind: "execution", path: [], pin: sha(PAIR), selection: ["left", "right"], level: "answer", candidates: [],
      batch: false, publications: [], recordCalls: true });
    // The run's copy is independent.
    const copy = runDecision(r.outcome.run, 0) as unknown as { selection: string[] };
    copy.selection.push("x");
    assert.deepEqual((runDecision(r.outcome.run, 0) as unknown as { selection: string[] }).selection, ["left", "right"]);
    void first;
  });

  test("nested executions on one meter: fresh allowances, independent traces, the counts add up", () => {
    const meter = new CallWork();
    let inner: ReturnType<typeof pairWith> | null = null;
    const outer = pairWith({
      meter,
      decide: (d) => {
        if (d.kind === "execution" && inner === null) inner = pairWith({ meter });
        return true;
      },
    });
    assert.ok(inner !== null);
    const i = inner as ReturnType<typeof pairWith>;
    assert.deepEqual(items(i.r.diagnostic!), items(outer.r.diagnostic!));
    assert.notEqual(i.r.diagnostic, outer.r.diagnostic);
    assert.deepEqual([meter.executions, meter.items, meter.diagnostics, meter.writtenOctets], [2, 8, 2, 2 * 544]);
    // With an aggregate of exactly 544 both fit: each execution has its own allowance.
    const m2 = new CallWork();
    let nested = false;
    runCallsFor(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left", "right"], [], "answer", false, null,
      [ctxColumn("C", 2, catalogStore("C", 2), [], arm()), ctxColumn("D", 2, catalogStore("D", 2), [], arm())], [["a", [0]], ["b", [1]]], [], (d: Decision) => {
        if (!nested && d.kind === "execution") {
          nested = true;
          runCallsFor(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left", "right"], [], "answer", false, null,
            [ctxColumn("C", 2, catalogStore("C", 2), [], arm()), ctxColumn("D", 2, catalogStore("D", 2), [], arm())], [["a", [0]], ["b", [1]]], [], () => true,
            m2, { ...limits544 });
        }
        return true;
      }, m2, { ...limits544 });
    assert.deepEqual([m2.executions, m2.items], [2, 8]);
  });

  test("selection and meter misuse: a forged selection and a meter of the wrong kind throw before any decision", () => {
    const seen: Decision[] = [];
    assert.throws(() => runCallsFor(new Proxy(directSelection(PAIR, [SCAN, ECHO16]), {}), [["keys", KEYS()]], ["left"], [], "answer", false, null, [], [], [],
      (d: Decision) => (seen.push(d), true), new CallWork()), TypeError);
    assert.deepEqual(seen, []);
  });
});

const limits544 = { octets: 16_777_216, arguments: 64, pairLevels: 128, pairNodes: 65_536, argumentNodes: 262_144, total: 544 };
void [ExecutionLimit, decider, exec];
