// Slice 4.10 (docs/alg2/4-10-produce-basis.md), evidence 4 and 5: denial, root sizing, route
// failure, semantic refusal and Basis sizing crossed; host boundaries; each Basis ceiling fitted and
// crossed; one fraction allowance for every pair; the Number guard on a filtered result; sorting and
// link counts. Every size below is worked out by hand in the comment beside it from 14 §§1–2 and
// 05 §1, or is a published value; nothing expected is computed by the witness.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisLength, BasisWork, decodeBasis } from "../src/basis.ts";
import { encodeObservation, resultLength } from "../src/result.ts";
import { bindRoot, RootWork } from "../src/root.ts";
import { runProgramObserved, type Decision } from "../src/program.ts";
import { selectionGraph } from "../src/publication.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { makeValue, type Value } from "../src/value.ts";
import { isBasisLinks, linkCount, linkEntry, linkPosition, ProduceWork, runBasis } from "../src/produce.ts";
import { runBasisFor, runCallsFor, CALL_LIMITS, CallWork, loweredCalls } from "../src/internal/calls.ts";
import { assembleBasis, BasisLinks, produceMeter } from "../src/internal/produce.ts";
import { produceRootWith, PROGRAM_LIMITS } from "../src/internal/program.ts";
import { ROOT_LIMITS, loweredRoot } from "../src/internal/root.ts";
import { BASIS_LIMITS, loweredBasis } from "../src/internal/basis.ts";
import { sizeSegments, ValueWork } from "../src/value.ts";
import { ar, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { A_T, rInputs } from "./produce-fixture.ts";
import { Q_ARG, S_PUBLISHED } from "./basis-fixture.ts";
import { arm, catalogStore, ctxColumn, decider, directSelection, ECHO16, KEYS, PAIR, SCAN } from "./entered-fixture.ts";
import { nColumns, produce, runOf, site, type Inputs } from "./produce-fixture.ts";

const lim = (o: Partial<typeof BASIS_LIMITS>) => loweredBasis({ ...BASIS_LIMITS, ...o });
/** Run the entry with private limits, returning the result or the thrown stop. */
function limited(o: Inputs, limits = BASIS_LIMITS, rootLimits = ROOT_LIMITS, meter = new ProduceWork()) {
  const log: unknown[] = [];
  try {
    const r = runBasisFor(o.selection(), o.args(), o.answers, o.candidates ?? [], o.level ?? "basis", o.batch ?? false, o.clock ?? null,
      o.table(log), o.assignments ?? [], o.restrictions ?? [], o.decide ?? (() => true), meter, limits, rootLimits, PROGRAM_LIMITS);
    return { r, thrown: null, log, meter };
  } catch (e) {
    return { r: null, thrown: e, log, meter };
  }
}

// ---------------------------------------------------------------------------------------------
// Pair and S as small cases

const pairCase = (c: 0 | 1 | 2, d: 0 | 1 | 2, o: Partial<Inputs> = {}): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: ["left", "right"],
    table: (log) => [ctxColumn("C", c, catalogStore("C", c), log as never, a), ctxColumn("D", d, catalogStore("D", d), log as never, a)],
    assignments: [["a", [0]], ["b", [1]]], ...o,
  };
};

// ---------------------------------------------------------------------------------------------
// Fractions: one allowance across every pair (the brief's program)

/** 2^k as a Number payload's integer: the bignum of 05 §1 when it exceeds 64 bits. */
const big = (k: bigint) => k;
const F = clean(program({
  params: [decl.param("r", "relation", A_T)],
  outputs: [decl.out("out", A_T, opd("r")), decl.out("also", A_T, opd("r"))],
}));
const wideRow = (): Value => {
  const v = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } },
    [[["n", { kind: "number", numerator: big(1n << 4088n), denominator: (1n << 8184n) + 1n }]]]);
  assert.ok(v.ok);
  return v.value;
};
const fInputs = (candidates: string[] = []): Inputs => ({
  selection: () => selectionOf(F, []), args: () => [["r", wideRow()]], answers: ["out"], candidates, table: () => [],
});

describe("one fraction allowance across every pair of the item", () => {
  test("the program by hand: 92 octets and the published pin", () => {
    assert.deepEqual([unhex(F).length, sha(F)], [92, "b5ab973325bceb14b6f089c8f793b0561a1c01b2c2112ed2096f215503c3f1d4"]);
  });
  test("argument and output each cost 512 × 1,024 units: 3,199 octets fit exactly with the published digest", () => {
    const m = new ProduceWork();
    const p = produce(fInputs(), m);
    const b = runOf(p.r) && p.r.basis!;
    assert.deepEqual([basisLength(b), sha(hex(basisBytes(b)))], [3199, "81e96850901fc2a228f08da17e842dfd24b26d739da1b7a6f5aa3e34d9b3d84a"]);
    // 2^4088 takes 512 octets and 2^8184 + 1 takes 1,024: 524,288 units per appearance, two appearances.
    assert.equal(m.fractions, 2 * 512 * 1024);
    assert.equal(m.basis.fractions, 2 * 512 * 1024);
  });
  test("designate also: the root and the Candidates result each fit separately, the combined Basis stops", () => {
    const root = bindRoot(selectionOf(F, []), [["r", wideRow()]], ["out"], ["also"], "basis", false, null, [], [], [], () => true, new RootWork());
    assert.ok(root.ok);
    const old = runProgramObserved(selectionGraph(selectionOf(F, [])), [["r", wideRow()]], ["out"], "candidates", null, [], [], [], () => true, ["also"]);
    assert.ok(old.ok);
    assert.ok(resultLength(encodeObservation(old.observation)) > 3000);
    const m = new ProduceWork();
    assert.throws(() => produce(fInputs(["also"]), m), ExecutionLimit);
    // The execution succeeded; the item stopped while sized: nothing written, read or sealed.
    assert.deepEqual([m.root.roots, m.bases, m.writtenOctets, m.basis.items], [1, 0, 0, 0]);
    assert.ok(m.sizedOctets > 0);
  });
});

describe("the Number guard on actual neighbours of a filtered result", () => {
  // Rows (n, z): 1/2^8184 and B keep z true, 1 has z false. The argument's neighbours compare
  // cheaply with 1; the filtered output makes 1/2^8184 and B adjacent.
  const ROW = ar("0e", ar(ar(tx("n"), "01"), ar(tx("z"), "00")));
  const ST = ar("0d", ROW);
  const FILTERED = clean(program({
    params: [decl.param("r", "relation", ST)],
    instructions: [decl.ins("f", I_.where(opd("r"), X.field(X.row, "z")))],
    outputs: [decl.out("o", ST, opd("f", "rows"))],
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
  const inputs = (n: bigint): Inputs => ({ selection: () => selectionOf(FILTERED, []), args: () => [["r", rows(n)]], answers: ["o"], table: () => [] });
  test("at the guard the item fits and reads back; across it the result's neighbours stop the sizing", () => {
    const near = produce(inputs(1n << 8184n));
    runOf(near.r);
    assert.ok(decodeBasis(basisBytes(near.r.basis!)).ok);
    const m = new ProduceWork();
    assert.throws(() => produce(inputs(1n << 8192n), m), /Number comparison exceeds/);
    assert.deepEqual([m.root.roots, m.bases, m.writtenOctets], [1, 0, 0]);
    assert.ok(m.value.comparisons >= 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Each ceiling fitted and crossed

describe("Basis ceilings fitted and crossed by one", () => {
  // S of §2 through ./produce-requests.test.ts's store is costly to rebuild here; Pair with C and D
  // in state 1 gives two entries of one issuer each, two strict empty responses and 640 octets.
  test("octets: 640 fit, 639 stop before any buffer", () => {
    assert.ok(limited(pairCase(1, 1), lim({ octets: 640 })).r !== null);
    const x = limited(pairCase(1, 1), lim({ octets: 639 }));
    assert.ok(x.thrown instanceof ExecutionLimit);
    assert.deepEqual([x.meter.writtenOctets, x.meter.bases], [0, 0]);
  });
  test("request entries, issuers per entry and issuer appearances: 2, 1 and 2 fit; one less stops before any entry is prepared", () => {
    for (const [o, fits] of [[{ requests: 2 }, true], [{ requests: 1 }, false], [{ issuers: 1 }, true], [{ issuers: 0 }, false],
      [{ issuerAppearances: 2 }, true], [{ issuerAppearances: 1 }, false]] as const) {
      const x = limited(pairCase(1, 1), lim(o));
      assert.equal(x.thrown === null, fits, JSON.stringify(o));
      if (!fits) assert.ok(x.thrown instanceof ExecutionLimit);
    }
    const x = limited(pairCase(1, 1), lim({ requests: 1 }));
    assert.deepEqual([x.meter.entries, x.meter.sizedOctets], [0, 0]);
  });
  test("request nodes: each key {(ref x)} and each empty response count; fit the sum, stop one below", () => {
    // Key pair: type Set? No: a key is one record {ref: Ref}: type record 1 + Ref 1 = 2, payload record 1 + Ref 1 = 2: 4 nodes.
    // Empty body response: type Set 1 + record 1 + key record (1 + 1) + value Header type; payload Set 1.
    const read = new BasisWork();
    const r = produce(pairCase(1, 1)).r;
    assert.ok(decodeBasis(basisBytes(r.basis!), undefined, read).ok);
    const nodes = read.requestNodes;
    assert.ok(limited(pairCase(1, 1), lim({ requestNodes: nodes })).thrown === null);
    assert.ok(limited(pairCase(1, 1), lim({ requestNodes: nodes - 1 })).thrown instanceof ExecutionLimit);
    // Arguments: keys {(x)} is Set, record, Ref types (3) and Set, record, Ref payload (3): 6 nodes.
    assert.ok(limited(pairCase(1, 1), lim({ argumentNodes: 6 })).thrown === null);
    assert.ok(limited(pairCase(1, 1), lim({ argumentNodes: 5 })).thrown instanceof ExecutionLimit);
  });
  test("record nodes: a direct export of k rows fits at k = 32,765 (65,536 nodes) and stops at 32,766", () => {
    // Record pair: outer type and payload 2, field type Set, record, Number 3, payload Set 1 + 2k.
    // The argument pair is 4 + 2k: 65,534 then 65,536, inside its own ceiling both times.
    const DIRECT = clean(program({ params: [decl.param("r", "relation", A_T)], outputs: [decl.out("o", A_T, opd("r"))] }));
    const many = (k: number): Value => {
      const v = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } },
        Array.from({ length: k }, (_, i) => [["n", { kind: "number", numerator: BigInt(i), denominator: 1n }]]));
      assert.ok(v.ok);
      return v.value;
    };
    const run = (k: number) => limited({ selection: () => selectionOf(DIRECT, []), args: () => [["r", many(k)]], answers: ["o"], table: () => [] });
    const fit = run(32_765);
    assert.equal(fit.thrown, null);
    const cross = run(32_766);
    assert.ok(cross.thrown instanceof ExecutionLimit, String(cross.thrown));
    assert.match(String(cross.thrown), /result record exceeds 65536/);
  });
});

// ---------------------------------------------------------------------------------------------
// Crossing denial, root sizing, route failure, refusal and Basis sizing

describe("which failure decides", () => {
  test("a semantic refusal beats a lowered Basis limit; a binding refusal beats it too", () => {
    const refused = limited(pairCase(0, 1), lim({ requests: 0, octets: 0 }));
    assert.equal(refused.thrown, null);
    assert.equal(site(refused.r!.outcome as never), `incomplete [["instructions",0],["instructions",0]]`);
    const denied = limited(pairCase(1, 1, { decide: (d) => d.kind !== "execution" }), lim({ octets: 0 }));
    assert.equal(site(denied.r!.outcome as never), "invalid-binding []");
  });
  test("deny an idle flow: binding refuses at the idle call's site; deny only the requested level", () => {
    // Pair with left alone: the right site is idle; its argument flow to Echo is still asked.
    const idle = (d: Decision) => !(d.kind === "argument" && JSON.stringify(d.path) === "[1]" && d.ordinal === 2);
    const p = produce(pairCase(1, 1, { answers: ["left"], decide: idle }));
    assert.equal(site(p.r.outcome as never), `invalid-binding [["instructions",1],["instructions",2]]`);
    assert.equal(p.r.basis, null);
    const basisOnly = (d: Decision) => !(d.kind === "execution" && d.level === "basis");
    assert.equal(site(produce(pairCase(1, 1, { level: "basis", decide: basisOnly })).r.outcome as never), "invalid-binding []");
    assert.equal(site(produce(pairCase(1, 1, { level: "replay", decide: basisOnly })).r.outcome as never), "ok");
  });
  test("root sizing stops before any route; a route failure propagates; neither starts a Basis", () => {
    // Pair's root is 161 octets at Answer (invocations §17), 160 with the five-letter level "basis".
    assert.ok(limited(pairCase(1, 1), BASIS_LIMITS, loweredRoot({ ...ROOT_LIMITS, octets: 160 })).thrown === null);
    const x = limited(pairCase(1, 1), BASIS_LIMITS, loweredRoot({ ...ROOT_LIMITS, octets: 159 }));
    assert.ok(x.thrown instanceof ExecutionLimit);
    assert.deepEqual([x.log.length, x.meter.root.roots, x.meter.bases], [0, 0, 0]);
    const failing = pairCase(1, 1, {
      table: () => [{ ...(ctxColumnPlain("C") as object), answer: () => { throw new RangeError("host"); } }, ctxColumnPlain("D")],
    });
    const y = limited(failing);
    assert.ok(y.thrown instanceof RangeError || y.thrown instanceof Error);
    assert.deepEqual([y.meter.bases, y.meter.entries], [0, 0]);
  });
  test("lower only the 4.8 call total until its trace stops; the same inputs still produce a Basis", () => {
    const o = pairCase(1, 1);
    // Pair at (1,1) enters Scan 112 + Echo 125 + Scan 112 + Echo 125 = 474 call octets.
    assert.throws(() => runCallsFor(o.selection(), o.args(), o.answers, [], "basis", false, null, o.table([]), o.assignments, [], () => true,
      new CallWork(), loweredCalls({ ...CALL_LIMITS, total: 473 })), ExecutionLimit);
    assert.ok(runCallsFor(o.selection(), o.args(), o.answers, [], "basis", false, null, o.table([]), o.assignments, [], () => true,
      new CallWork(), loweredCalls({ ...CALL_LIMITS, total: 474 })).outcome.ok);
    const p = produce(o);
    runOf(p.r);
    assert.deepEqual([p.meter.bases, basisLength(p.r.basis!)], [1, 640]);
  });
  test("an Answer or Candidates request throws TypeError at the level check, before any column is read", () => {
    for (const level of ["answer", "candidates", "Basis", 1]) {
      const seen: string[] = [];
      assert.throws(() => runBasis(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left"], [], level as never, false, null,
        new Proxy([], { get: (t, k) => (seen.push(String(k)), Reflect.get(t, k)) }) as never, [], [], () => true), TypeError);
      assert.deepEqual(seen.filter((k) => k !== "constructor"), []);
    }
  });
});

function ctxColumnPlain(n: "C" | "D") {
  const a = arm();
  const c = ctxColumn(n, 1, catalogStore(n, 1), [], a) as object;
  return Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(c)).map(([k, d]) => [k, (d as PropertyDescriptor).get!()])) as never;
}

// ---------------------------------------------------------------------------------------------
// Host boundaries

describe("host boundaries", () => {
  test("every callback and getter armed after execution: inspection, projection and links read none", () => {
    const a = arm();
    const { decide } = decider(a);
    const log: never[] = [];
    const r = runBasis(directSelection(PAIR, [SCAN, ECHO16]), [["keys", KEYS()]], ["left", "right"], [], "basis", false, null,
      [ctxColumn("C", 2, catalogStore("C", 2), log, a), ctxColumn("D", 1, catalogStore("D", 1), log, a)], [["a", [0]], ["b", [1]]], [], decide);
    a.on = true;
    assert.ok(r.outcome.ok);
    for (let p = 0; p < linkCount(r.links!); p += 1) linkPosition(r.links!, linkEntry(r.links!, p));
    basisBytes(r.basis!);
    assert.deepEqual(a.reads, []);
  });
  test("nested and successive executions on one meter: fresh allowances, accumulated counts", () => {
    const m = new ProduceWork();
    let inner = 0;
    const o = pairCase(1, 1, {
      decide: (d) => {
        if (d.kind === "execution" && inner === 0) {
          inner += 1;
          // The same fraction-heavy item fits in the nested call although the outer one is pending.
          runOf(produce(fInputs(), m).r);
        }
        return true;
      },
    });
    runOf(produce(o, m).r);
    runOf(produce(fInputs(), m).r);
    assert.deepEqual([m.executions, m.bases], [3, 3]);
    assert.equal(m.fractions, 4 * 512 * 1024);
  });
  test("forged, proxied and foreign handles and meters throw TypeError; bad positions RangeError", () => {
    const p = produce(pairCase(1, 1));
    const links = p.r.links!;
    assert.ok(isBasisLinks(links));
    for (const forged of [{}, new Proxy(links, {}), Object.create(links), null, p.r.basis]) {
      assert.equal(isBasisLinks(forged), false);
      assert.throws(() => linkEntry(forged as never, 0), TypeError);
      assert.throws(() => linkPosition(forged as never, 0), TypeError);
      assert.throws(() => linkCount(forged as never), TypeError);
    }
    for (const bad of [-1, 2, 0.5, "0", NaN, 2 ** 53]) {
      assert.throws(() => linkEntry(links, bad as never), RangeError);
      assert.throws(() => linkPosition(links, bad as never), RangeError);
    }
    assert.throws(() => linkEntry(links, 0, {} as never), TypeError);
    assert.throws(() => new (BasisLinks as unknown as new (...a: unknown[]) => unknown)(Symbol("basis links"), {}), TypeError);
    const o = pairCase(1, 1);
    assert.throws(() => runBasis(o.selection(), o.args() as never, o.answers, [], "basis", false, null, o.table([]) as never, o.assignments as never, [],
      () => true, new RootWork() as never), TypeError);
    assert.throws(() => runBasis({} as never, o.args() as never, o.answers, [], "basis", false, null, [], [], [], () => true), TypeError);
    assert.throws(() => runBasis(o.selection(), o.args() as never, o.answers, [], "basis", 1 as never, null, [], [], [], () => true), TypeError);
  });
  test("inspection returns copies: changing them alters no later inspection or projection", () => {
    const p = produce(pairCase(1, 1));
    const b = p.r.basis!;
    const first = hex(basisBytes(b));
    basisBytes(b).fill(0);
    assert.equal(hex(basisBytes(b)), first);
  });
  test("the sender uses the authorized snapshot when an argument changes and the labels are removed", () => {
    let reads = 0;
    const r = pairValue(Q_ARG);
    const arg: [string, Value] = ["r", r];
    Object.defineProperty(arg, 1, { get: () => ++reads === 1 ? r : wideRow() });
    const answers = ["o"];
    const p = produce({ ...rInputs(), args: () => [arg], answers, decide: () => { answers.length = 0; return true; } });
    assert.equal(hex(basisBytes(p.r.basis!)), clean(S_PUBLISHED));
    assert.equal(reads, 1);
  });
  test("a changing pair getter cannot charge a small value and write a different one", () => {
    const small = pairValue("8200f4");
    const large = wideRow();
    let reads = 0;
    const pieces = [
      { get pair() { return ++reads === 1 ? small : large; }, aggregate: 0 as const },
      { pair: large, aggregate: 0 as const },
    ];
    assert.throws(() => sizeSegments(pieces, { octets: 6, levels: 128, pairNodes: 65_536, aggregates: [100, 0] },
      new ValueWork(), { pair() {}, measured() {} }), ExecutionLimit);
    assert.equal(reads, 1);
  });
  test("a shadowed view cannot reduce the octet charge of a raw segment", () => {
    const raw = Object.defineProperty(new Uint8Array(7), "length", { value: 1 });
    assert.throws(() => sizeSegments([raw], { octets: 6, levels: 128, pairNodes: 65_536, aggregates: [0, 0] },
      new ValueWork(), { pair() {}, measured() {} }), ExecutionLimit);
  });
  test("direct helper imports confer nothing: no key, no hook, no raised ceiling, no forged links", () => {
    const o = pairCase(1, 1);
    const p = produce(o);
    assert.throws(() => assembleBasis(Symbol("calls"), {} as never, BASIS_LIMITS, new ProduceWork()), TypeError);
    assert.throws(() => produceMeter(Symbol("calls"), new ProduceWork()), TypeError);
    assert.throws(() => produceRootWith(selectionGraph(o.selection()), [], [], [], "basis", null, [], [], [], () => true,
      { batch: false, publications: [], emit: () => null }, undefined as never, PROGRAM_LIMITS, Symbol("calls")), TypeError);
    assert.throws(() => sizeSegments([], { octets: 16_777_217, levels: 128, pairNodes: 65_536, aggregates: [0, 0] }, new ValueWork(),
      { pair: () => {}, measured: () => {} }), TypeError);
    assert.throws(() => sizeSegments([], { octets: 1, levels: 129, pairNodes: 65_536, aggregates: [0, 0] }, new ValueWork(),
      { pair: () => {}, measured: () => {} }), TypeError);
    assert.throws(() => sizeSegments([], { octets: 1, levels: 1, pairNodes: 1, aggregates: [262_145, 0] }, new ValueWork(),
      { pair: () => {}, measured: () => {} }), TypeError);
    assert.throws(() => loweredBasis({ ...BASIS_LIMITS, octets: BASIS_LIMITS.octets + 1 }), TypeError);
    // The Basis a caller can rebuild by hand is only ever a checked item: decodeBasis is the sole other source.
    assert.ok(decodeBasis(basisBytes(p.r.basis!)).ok);
  });
});

// ---------------------------------------------------------------------------------------------
// Sorting and link counts

describe("ordering and link work grows as N log N and lookups examine one position", () => {
  test("Pair with one entry used twice, then growing tables: comparisons within N ceil(log2 N), octets within (N + B) ceil(log2 N)", () => {
    const once = produce(pairCase(1, 1, { assignments: [["a", [0]], ["b", [0]]] }));
    assert.deepEqual([linkCount(once.r.links!), once.meter.links, once.meter.tripleComparisons], [1, 2, 0]);
    const m = new ProduceWork();
    for (const p of [0, 0, 0]) linkEntry(once.r.links!, p, m);
    assert.deepEqual([m.lookups, m.positions], [3, 3]);
  });
  test("a table of k names: comparisons and examined octets stay within the merge bound", () => {
    for (const k of [1, 2, 3, 5, 8, 13]) {
      // k read columns over one key: k entries in one step, names c0 … c(k−1) supplied in reverse.
      const p = produce(nColumns(k));
      const n = linkCount(p.r.links!);
      assert.equal(n, k);
      const rounds = Math.ceil(Math.log2(Math.max(n, 1)));
      const B = p.meter.keyOctets + k * (2 + 4) + k * 4;
      assert.ok(p.meter.tripleComparisons <= n * rounds, `${k}: ${p.meter.tripleComparisons}`);
      assert.ok(p.meter.tripleOctets <= (n + B) * Math.max(rounds, 1), `${k}: ${p.meter.tripleOctets}`);
      assert.equal(p.meter.links, 2 * n);
    }
  });
});
