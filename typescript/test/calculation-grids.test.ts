import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, type BasisCalculation } from "../src/replay.ts";
import { inputsInstance, inputsInstances } from "../src/replay.ts";
import { encodeValuePair, setSize } from "../src/value.ts";
import { inspectedSpec, K, pair, withdrawalMember, type BasisSpec, type Component4, type Entry } from "./basis-fixture.ts";
import { ar, bs, header, hex, mb, MB_SPEC, n as N_REF, REF_KEY_T, refKey, sha, tg, POINTER_T, pointer, rec } from "./hand.ts";
import { item, record } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { A_T, aPair, boolPair, checkItem, GATE, GATE_PIN, num, numberPair } from "./produce-fixture.ts";
import { decl, I_, I_T, opd, program, X } from "./policy-fixture.ts";
import { COMPARE, H_T } from "./slots-fixture.ts";
import { WINDOW_GRAPH, WINDOW_ITEMS, windowInputs } from "./inputs-fixture.ts";
import { calculated, concatenation, fresh, inputsOf, produce, stage } from "./calculation-fixture.ts";
import { useOf, windowPasses } from "./helpers/calculations.ts";

const GATE_GRAPH = lazyValue(() => graphOf(GATE, []));
const SUBSETS: readonly (readonly number[])[] = [[], [5], [6], [5, 6]];
const rowsOf = (rows: readonly number[]) => ar(...rows.map((x) => ar(num(x))));
function gateClaim(on: boolean, a: number, limit: number, kept: number, input: number): string {
  return item({
    pin: GATE_PIN, publications: [], at: null, args: [[0, boolPair(on)], [1, aPair(SUBSETS[a]!)], [2, numberPair(limit)]],
    slots: [], restrictions: [], requests: [],
    outputs: record([["kept", A_T, rowsOf(SUBSETS[kept]!)]]), candidates: record([["input", A_T, rowsOf(SUBSETS[input]!)]]),
  });
}
/** By hand: input is a; kept is a when on is false, otherwise the rows strictly above limit. */
const gateKept = (on: boolean, a: number, limit: number) => SUBSETS[a]!.filter((x) => !on || x > limit);
const sameRows = (x: readonly number[], y: readonly number[]) => x.length === y.length && x.every((v, i) => v === y[i]);
function* gateGrid() {
  for (const on of [false, true]) for (let a = 0; a < 4; a += 1) for (const limit of [5, 6]) {
    for (let kept = 0; kept < 4; kept += 1) for (let input = 0; input < 4; input += 1) {
      const pass = sameRows(SUBSETS[kept]!, gateKept(on, a, limit)) && input === a;
      yield { on, a, limit, kept, input, pass, rightAnswer: sameRows(SUBSETS[kept]!, gateKept(on, a, limit)) };
    }
  }
}

describe("§17 did the candidate come from this input?", () => {
  test("by hand: 16 passes and 48 right Answers with wrong Candidates; both published concatenations", () => {
    const all: string[] = [];
    const passing: string[] = [];
    let wrongCandidates = 0;
    for (const g of gateGrid()) {
      const h = gateClaim(g.on, g.a, g.limit, g.kept, g.input);
      all.push(h);
      if (g.pass) passing.push(h);
      else if (g.rightAnswer) wrongCandidates += 1;
    }
    assert.deepEqual([all.length, passing.length, wrongCandidates], [256, 16, 48]);
    assert.deepEqual(concatenation(all), [38_144, "bcd586ffd2c9b4c1187ee7d943d55692ea276069ac448ad6b7b139a2600dac04"]);
    assert.deepEqual(concatenation(passing), [2360, "cbecb6898664d3bc6d9adcb7044cebdca4dd0a3d697013f8ce2569f02bafe820"]);
  });
  test("every claim passes 4.11 and the witness agrees with each derived calculation", () => {
    const graph = GATE_GRAPH();
    for (const g of gateGrid()) {
      const h = gateClaim(g.on, g.a, g.limit, g.kept, g.input);
      assert.equal(stage(h, graph), g.pass ? "pass" : "fail", JSON.stringify(g));
    }
  });
  test("the 16 passes: 16 input rows, ten kept and six rejected; only the eight rows with on true reach the comparison", () => {
    const graph = GATE_GRAPH();
    let inputs = 0;
    let kept = 0;
    let rejected = 0;
    let compared = 0;
    for (const g of gateGrid()) {
      if (!g.pass) continue;
      const c = calculated(gateClaim(g.on, g.a, g.limit, g.kept, g.input), graph);
      const f = c.instances[0]!.instructions[0]!;
      assert.ok(f.executed && f.operation === "where");
      const links = f.run.links();
      assert.ok(links.kind === "where");
      // The hand model, row by row in A's order.
      const rows = SUBSETS[g.a]!;
      assert.deepEqual(links.decisions, rows.map((x) => !g.on || x > g.limit));
      assert.deepEqual(links.kept, rows.flatMap((x, i) => (!g.on || x > g.limit ? [i] : [])));
      inputs += f.run.inputSize;
      kept += links.kept.length;
      rejected += f.run.inputSize - links.kept.length;
      // The comparison is the then-arm: it runs for a row only when on is true.
      const on = c.instances[0]!.arguments[0];
      assert.ok(on !== undefined);
      // if and on, then either one literal or gt, field, row and limit.
      const active = hex(encodeValuePair(on).bytes) === boolPair(true);
      if (active) compared += f.run.inputSize;
      // The candidate is the parameter itself; the answer is f's rows.
      const a = c.instances[0]!.arguments[1];
      assert.ok(a !== undefined);
      assert.equal(c.candidates[0]!, a);
      assert.equal(c.outputs[0]!, f.value);
      assert.equal(c.reads.length, 0);
    }
    assert.deepEqual([inputs, kept, rejected, compared], [16, 10, 6, 8]);
  });
});

// Gate with an idle value parameter before and a relation q after its parameters.
const IDLE_GATE = program({
  params: [decl.param("idle", "value", "01"), decl.param("on", "value", "00"), decl.param("a", "relation", A_T), decl.param("limit", "value", "01"),
    decl.param("q", "relation", A_T)],
  instructions: [decl.ins("f", I_.where(opd("a"), X.if(X.param("on"), X.bin("gt", X.field(X.row, "n"), X.param("limit")), X.literal("00", "f5"))))],
  outputs: [decl.out("kept", A_T, opd("f", "rows")), decl.out("input", A_T, opd("a")), decl.out("other", A_T, opd("q"))],
});
const idleClaim = (field: "input" | "other") => item({
  pin: sha(IDLE_GATE), publications: [], at: null, args: [[1, boolPair(true)], [2, aPair([5, 6])], [3, numberPair(5)]],
  slots: [], restrictions: [], requests: [],
  outputs: record([["kept", A_T, rowsOf([6])]]), candidates: record([[field, A_T, rowsOf([5, 6])]]),
});

describe("§17 Gate with idle before and q after: missing value parameters on either side of the used ones", () => {
  test("the program is 247 octets at its pin; input passes, other fails before calculation", () => {
    assert.deepEqual([IDLE_GATE.length / 2, sha(IDLE_GATE)], [247, "061e9b58500b5f028bba2bf7b346fa66262204d7e2458719ce02c8988196e496"]);
    const graph = graphOf(IDLE_GATE, []);
    const input = idleClaim("input");
    const other = idleClaim("other");
    assert.deepEqual([input.length / 2, sha(input)], [157, "aa4e74e756206b776e43019939fbf8de9a1f425cb4bd8afbe70b211113579962"]);
    assert.deepEqual([other.length / 2, sha(other)], [157, "f53f8864d9d4cf70d1059e243ab336f8409b39db151c4e9e74cc7b204a6141db"]);
    assert.equal(stage(input, graph), "pass");
    assert.equal(stage(other, graph), "inputs");
  });
  test("idle and q stay absent and unbound: no default, no placeholder, and the where binds only what the Basis carries", () => {
    const c = calculated(idleClaim("input"), graphOf(IDLE_GATE, []));
    assert.deepEqual([0, 1, 2, 3, 4].map((p) => (c.instances[0]!.arguments[p] !== undefined)), [false, true, true, true, false]);
    const f = c.instances[0]!.instructions[0]!;
    assert.ok(f.executed && f.operation === "where");
    // Bound in name order: the operand a, limit and on; idle is declared but not bound.
    assert.deepEqual(f.run.bindings().map(([name]) => name), ["a", "limit", "on"]);
    assert.ok(f.run.bindings().every(([, v]) => v !== undefined));
    assert.equal(hex(encodeValuePair(c.outputs[0]!).bytes), aPair([6]));
  });
});

const COMPARE_GRAPH = lazyValue(() => graphOf(COMPARE, []));
const KEYS = [mb, N_REF] as const;
const NAMES = ["aa", "x", "z"] as const;
type Name = (typeof NAMES)[number];
const comp = (name: string): Component4 => [name, "4d", "01", []];
const bodyKey = (ref: string) => pair(REF_KEY_T, refKey(ref));
const qPair = (refs: readonly string[]) => pair(I_T, ar(...refs.map((r) => ar(bs(r)))));
/** Member 52's entries 0 and 1 (A's misses at b and n) and 7 and 9 (M's hits at b and n). */
const M52 = lazyValue(() => {
  const spec = inspectedSpec(fresh(hex(withdrawalMember(52))));
  const r = spec.requests;
  for (const [i, name, ref] of [[0, "A", mb], [1, "A", N_REF], [7, "M", mb], [9, "M", N_REF]] as const) {
    assert.deepEqual([r[i]!.name, r[i]!.index, r[i]!.key], [name, "body", bodyKey(ref)]);
  }
  const head = ar(H_T, ar("00")).slice(0, -4);
  const rowOf = (response: string) => {
    assert.ok(response.startsWith(head + "81"));
    return response.slice(head.length + 2);
  };
  return {
    miss: [r[0]!.response, r[1]!.response] as const,
    hit: [r[7]!.response, r[9]!.response] as const,
    row: [rowOf(r[7]!.response), rowOf(r[9]!.response)] as const,
  };
});
/** One table entry under K alone speaking, qualification 1. */
const keyEntry = (name: string, key: number, digit: number): Entry => ({
  name, index: "body", key: bodyKey(KEYS[key]!), issuers: [[K, true]], qualification: "01",
  response: digit === 1 ? M52().miss[key]! : M52().hit[key]!,
});
/** Digits in table order aa, x, z and within each b then n; 0 omits, 1 misses, 2 hits. */
type Digits = readonly [number, number, number, number, number, number];
const digitOf = (d: Digits, name: Name, key: number) => d[NAMES.indexOf(name) * 2 + key]!;
const headerSet = (keys: readonly number[]) => ar(...keys.map((k) => M52().row[k]!));
function compareClaim(d: Digits, again: readonly number[], seenOverride?: readonly number[], q: readonly number[] = [0, 1]): string {
  const requests: Entry[] = [];
  for (const name of NAMES) for (let key = 0; key < 2; key += 1) if (digitOf(d, name, key) > 0) requests.push(keyEntry(name, key, digitOf(d, name, key)));
  // seen: the distinct hit rows supplied for look (z, aa), even when an entry is omitted.
  const seen = seenOverride ?? [0, 1].filter((k) => q.includes(k) && (digitOf(d, "z", k) === 2 || digitOf(d, "aa", k) === 2));
  return item({
    pin: sha(COMPARE), publications: [], at: null, args: [[0, qPair(q.map((k) => KEYS[k]!))]],
    slots: [[comp("z"), comp("aa")], [comp("aa"), comp("x")]], restrictions: [], requests,
    outputs: record([["again", H_T, headerSet(again)]]), candidates: record([["seen", H_T, headerSet(seen)]]),
  });
}
const AGAIN = [[], [0], [1], [0, 1]] as const;
const digitsOf = (x: number): Digits => {
  const d: number[] = [];
  for (let p = 5; p >= 0; p -= 1) d.push(Math.floor(x / 3 ** p) % 3);
  return d as unknown as Digits;
};

/**
 * The hand model of Compare (h reads look = (z, aa) at q, ids projects h's keys, v reads
 * check = (aa, x) at ids): the first discrepancy, or for a pass every use with its table position.
 */
interface Model {
  readonly result: "absent at 0" | "absent at 2" | "extra x" | "wrong again" | "none";
  readonly uses: readonly { readonly name: Name; readonly key: number; readonly digit: number }[];
  readonly ids: readonly number[];
  readonly again: readonly number[];
}
function compareModel(d: Digits, again: readonly number[], q: readonly number[] = [0, 1]): Model {
  const uses: { name: Name; key: number; digit: number }[] = [];
  const visit = (keys: readonly number[], slot: readonly Name[]) => {
    for (const k of keys) for (const name of slot) {
      const digit = digitOf(d, name, k);
      if (digit === 0) return false;
      uses.push({ name, key: k, digit });
    }
    return true;
  };
  if (!visit(q, ["z", "aa"])) return { result: "absent at 0", uses, ids: [], again: [] };
  const ids = q.filter((k) => digitOf(d, "z", k) === 2 || digitOf(d, "aa", k) === 2);
  if (!visit(ids, ["aa", "x"])) return { result: "absent at 2", uses, ids, again: [] };
  // Every supplied entry must answer some use: only x can be supplied and never asked.
  for (let k = 0; k < 2; k += 1) if (digitOf(d, "x", k) > 0 && !ids.includes(k)) return { result: "extra x", uses, ids, again: [] };
  const actual = ids.filter((k) => digitOf(d, "aa", k) === 2 || digitOf(d, "x", k) === 2);
  if (!sameRows(actual, again)) return { result: "wrong again", uses, ids, again: actual };
  return { result: "none", uses, ids, again: actual };
}
/** Table position of (name, key) for digits d: entries in order aa, x, z, b before n, omitted ones skipped. */
function positionOf(d: Digits, name: Name, key: number): number {
  let p = 0;
  for (const nm of NAMES) for (let k = 0; k < 2; k += 1) {
    if (digitOf(d, nm, k) === 0) continue;
    if (nm === name && k === key) return p;
    p += 1;
  }
  throw new Error("absent");
}

describe("§18 which second questions follow from the first read?", () => {
  test("Compare is the published child; the four named claims and the empty seen edit by hand", () => {
    assert.deepEqual([COMPARE.length / 2, sha(COMPARE)], [407, "9e06a073938c6d268ab01690dcd418c229e8935f73f4a455eb9ac728c8c61ef3"]);
    const named: [Digits, number[], number, string][] = [
      [[2, 1, 0, 0, 2, 1], [0], 1673, "f3eac90a5f554ab4f12309881b54ba4a0b31383b696b652db23dee0ad4f4d685"],
      [[2, 1, 2, 0, 2, 1], [0], 1987, "692cf08e413d3a82a28b04e9080e3aca8cb67fcace9ae94714e6c759aed7a145"],
      [[2, 1, 2, 1, 2, 1], [0], 2180, "25147420f00babf66e69d2fd59c60873e461340ac030a9a24b39b3f1fb765ebd"],
      [[1, 1, 0, 0, 1, 1], [], 1189, "873c33622e6b42ce8623a0609ce3feb410981bcdac815e7aa1cc04c3dd23c54b"],
    ];
    for (const [d, again, octets, digest] of named) {
      const h = compareClaim(d, again);
      assert.deepEqual([h.length / 2, sha(h)], [octets, digest], d.join(""));
    }
    const edit = compareClaim([2, 1, 2, 0, 2, 1], [0], []);
    assert.deepEqual([edit.length / 2, sha(edit)], [1866, "15a0248b8c220b750ad684ae83db9591a81bd85dbec966bcbc09fd8805d03589"]);
  });
  test("by hand: first discrepancies, 49 passes, their uses and rows; both published concatenations", () => {
    const all: string[] = [];
    const passing: string[] = [];
    const counts: Record<Model["result"], number> = { "absent at 0": 0, "absent at 2": 0, "extra x": 0, "wrong again": 0, none: 0 };
    const sizes = [0, 0, 0];
    let entries = 0;
    let uses = 0;
    let repeated = 0;
    let misses = 0;
    let contributing = 0;
    let unionRows = 0;
    let reads = 0;
    for (let x = 0; x < 729; x += 1) {
      const d = digitsOf(x);
      for (const again of AGAIN) {
        const h = compareClaim(d, again);
        all.push(h);
        const m = compareModel(d, again);
        counts[m.result] += 1;
        if (m.result !== "none") continue;
        passing.push(h);
        sizes[m.ids.length]! += 1;
        const distinct = new Set(m.uses.map((u) => `${u.name}${u.key}`));
        entries += distinct.size;
        uses += m.uses.length;
        repeated += m.uses.length - distinct.size;
        misses += m.uses.filter((u) => u.digit === 1).length;
        contributing += m.uses.filter((u) => u.digit === 2).length;
        // One union row per key with a hit, before projection: h over q, v over ids.
        unionRows += m.ids.length + m.again.length;
        reads += 2;
      }
    }
    assert.deepEqual(counts, { "absent at 0": 2340, "absent at 2": 252, "extra x": 128, "wrong again": 147, none: 49 });
    assert.deepEqual(sizes, [1, 12, 36]);
    assert.deepEqual([entries, uses, repeated, misses, contributing, unionRows, reads], [280, 364, 84, 154, 210, 154, 98]);
    assert.deepEqual([all.length, passing.length], [2916, 49]);
    assert.deepEqual(concatenation(all), [4_915_728, "8ee57d4f2655332fe84411da83b25479e993fc11c1bd938ec2dac5e324d7f759"]);
    assert.deepEqual(concatenation(passing), [111_741, "0e19ba3b6dce6536746765ea5fbd972eb04af734f2e664ba457776adf64d9559"]);
  });
  test("every claim passes 4.11; the witness agrees with each decision, and on the 49 passes with every use, entry and union row", () => {
    const graph = COMPARE_GRAPH();
    const totals = { reads: 0, uses: 0, entries: 0, misses: 0, rows: 0, contributions: 0 };
    for (let x = 0; x < 729; x += 1) {
      const d = digitsOf(x);
      for (const again of AGAIN) {
        const m = compareModel(d, again);
        const inputs = inputsOf(compareClaim(d, again), graph);
        const r = calculatedOrNull(inputs);
        assert.equal(r === null ? "fail" : "pass", m.result === "none" ? "pass" : "fail", `${d.join("")} ${again.join("")}`);
        // A failure at an absent triple stops at its lookup: one missing triple, no union after it.
        if (m.result === "absent at 0" || m.result === "absent at 2") {
        }
        if (r === null) continue;
        assert.equal(r.uses.length, m.uses.length);
        m.uses.forEach((u, i) => {
          const f = useOf(r.uses[i], "read");
          assert.deepEqual([f.entry, f.rowCount], [positionOf(d, u.name, u.key), u.digit === 2 ? 1 : 0], `${d.join("")} use ${i}`);
        });
        totals.reads += r.reads.length;
        totals.uses += r.uses.length;
        totals.entries += new Set(m.uses.map((u) => `${u.name}${u.key}`)).size;
        for (let k = 0; k < r.reads.length; k += 1) {
          const f = r.reads[k]!;
          totals.rows += f.rows.length;
          totals.contributions += f.contributions;
        }
        for (let u = 0; u < r.uses.length; u += 1) if (useOf(r.uses[u], "read").rowCount === 0) totals.misses += 1;
      }
    }
    assert.deepEqual(totals, { reads: 98, uses: 364, entries: 280, misses: 154, rows: 154, contributions: 210 });
  });
  test("trace 212021 both ways: uses at 0 visit 3,0,4,1; at 2 visit 0,2; position 0 serves two sites", () => {
    const d: Digits = [2, 1, 2, 0, 2, 1];
    const c = calculated(compareClaim(d, [0]), COMPARE_GRAPH());
    assert.equal(c.reads.length, 2);
    const h = c.reads[0]!;
    const v = c.reads[1]!;
    assert.deepEqual([h.instance, h.instruction, h.slot, h.index, h.width, h.first, h.uses], [0, 0, 0, "body", 2, 0, 4]);
    assert.deepEqual([v.instance, v.instruction, v.slot, v.index, v.width, v.first, v.uses], [0, 2, 1, "body", 2, 4, 2]);
    assert.deepEqual(Array.from({ length: 6 }, (_, u) => c.uses[u]!.entry), [3, 0, 4, 1, 0, 2]);
    // The use's generating key, slot position and component: z then aa for b, then for n.
    assert.deepEqual(Array.from({ length: 4 }, (_, u) => [useOf(c.uses[u], "read").key, c.uses[u]!.member]), [[0, 0], [0, 1], [1, 0], [1, 1]]);
    // h: one union row for b with two contributors (z, aa), each row 0 of its own response; n has two misses.
    assert.equal(h.rows.length, 1);
    assert.deepEqual(c.reads[0]!.rows[0]!.contributors, [{ use: 0, row: 0 }, { use: 1, row: 0 }]);
    assert.deepEqual([c.reads[0]!.ranges[0]!, c.reads[0]!.ranges[1]!], [{ start: 0, end: 1 }, { start: 1, end: 1 }]);
    assert.deepEqual([useOf(c.uses[2], "read").rowCount, useOf(c.uses[3], "read").rowCount], [0, 0]);
    // v: both aa and x contribute b.
    assert.deepEqual(c.reads[1]!.rows[0]!.contributors, [{ use: 4, row: 0 }, { use: 5, row: 0 }]);
    // Position 0 (aa at b) has two uses at two sites, in execution order.
    assert.deepEqual(c.entries[0]!.uses, [1, 4]);
    assert.deepEqual([useOf(c.uses[1], "read").read, useOf(c.uses[4], "read").read], [0, 1]);
    assert.deepEqual([1, 2, 3, 4].map((e) => c.entries[e]!.uses), [[3], [5], [0], [2]]);
    // Backwards: v's key b is ids row 0, the projection of h's union row 0.
    const ids = c.instances[0]!.instructions[1]!;
    assert.ok(ids.executed && ids.operation === "project");
    const links = ids.run.links();
    assert.ok(links.kind === "project");
    assert.deepEqual(links.contributors, [[0]]);
    assert.equal(v.keys, ids.value);
    // The selected again and the designated seen are v's and h's rows.
    assert.equal(c.outputs[0]!, v.value);
    assert.equal(c.candidates[0]!, h.value);
  });
  test("110011: both results empty and the second read still has a typed empty result and no use", () => {
    const c = calculated(compareClaim([1, 1, 0, 0, 1, 1], []), COMPARE_GRAPH());
    const v = c.reads[1]!;
    assert.deepEqual([setSize(v.keys), v.uses, v.rows.length, setSize(v.value), c.uses.length], [0, 0, 0, 0, 4]);
    assert.equal(hex(encodeValuePair(v.value).bytes), pair(H_T, "80"));
  });
  test("the empty seen edit of 212021: all six uses follow and only the candidate comparison fails", () => {
    assert.equal(stage(compareClaim([2, 1, 2, 0, 2, 1], [0], []), COMPARE_GRAPH()), "fail");
  });
});

/** The calculation of a description, or null for a negative answer. */
function calculatedOrNull(inputs: ReturnType<typeof inputsOf>): BasisCalculation | null {
  const r = calculateBasis(inputs);
  return r.ok ? r.calculation : null;
}

/** A hit row of member 52 at b, rebuilt by hand from MB's fields, with the Header's generation num/den. */
const generationRow = (num_: number, den: number) => {
  assert.equal(ar(refKey(mb), header(mb, MB_SPEC)), M52().row[0]!, "the hand Header is member 52's row at b");
  return ar(refKey(mb), header(mb, MB_SPEC, { generation: ar(num_.toString(16).padStart(2, "0"), den.toString(16).padStart(2, "0")) }));
};
function oneBodyClaim(aa: string, z: string, seen: string): string {
  const response = (row: string) => pair(H_T, ar(row));
  return item({
    pin: sha(COMPARE), publications: [], at: null, args: [[0, qPair([mb])]],
    slots: [[comp("z"), comp("aa")], [comp("aa")]], restrictions: [],
    requests: [
      { name: "aa", index: "body", key: bodyKey(mb), issuers: [[K, true]], qualification: "01", response: response(aa) },
      { name: "z", index: "body", key: bodyKey(mb), issuers: [[K, true]], qualification: "01", response: response(z) },
    ],
    outputs: record([["seen", H_T, ar(seen)]]), candidates: record([]),
  });
}
const POINTERS_PROGRAM = program({
  params: [decl.param("q", "relation", I_T)], slots: [decl.slot("s")],
  instructions: [decl.ins("h", I_.read("s", "pointers", opd("q"))), decl.ins("v", I_.project(opd("h", "rows"), X.record()))],
  outputs: [decl.out("o", ar("0d", rec()), opd("v", "rows"))],
});
const PTR_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
const ptrRow = (role: string) => ar(refKey(mb), pointer(null, ar("00", "01"), mb, role, tg.text("t")));
function pointerClaim(split: boolean): string {
  const e = (name: string, rows: readonly string[]): Entry => ({
    name, index: "pointers", key: bodyKey(mb), issuers: [[K, true]], qualification: "01", response: pair(PTR_T, ar(...rows)),
  });
  return item({
    pin: sha(POINTERS_PROGRAM), publications: [], at: null, args: [[0, qPair([mb])]],
    slots: [split ? [comp("aa"), comp("z")] : [comp("aa")]], restrictions: [],
    requests: split ? [e("aa", [ptrRow("r")]), e("z", [ptrRow("s")])] : [e("aa", [ptrRow("r"), ptrRow("s")])],
    outputs: record([["o", ar("0d", rec()), ar("80")]]), candidates: record([]),
  });
}

describe("§20 could these rows come from one body?", () => {
  test("by hand: 1/2 on both sides passes; 1/3 on z fails the Header check; 1/3 in the claimed seen fails the comparison", () => {
    const half = generationRow(1, 2);
    const third = generationRow(1, 3);
    const same = oneBodyClaim(half, half, half);
    const split = oneBodyClaim(half, third, half);
    const claimed = oneBodyClaim(half, half, third);
    assert.deepEqual([same.length / 2, sha(same)], [1014, "597416417e394337a0558f12f986bcf5eb45e557895349200752f7f19d7d8f0a"]);
    assert.deepEqual([split.length / 2, sha(split)], [1014, "6b51a49e2ea5940e50dcd2becd972dbf9b336608b773b4050599bd66948c1c8c"]);
    assert.deepEqual([claimed.length / 2, sha(claimed)], [1014, "df7b47fcbe9a5fc432f7a4fa267f49e492e271ae623bb9d861089cee3a49d11c"]);
    assert.equal(stage(same, COMPARE_GRAPH()), "pass");
    assert.equal(stage(split, COMPARE_GRAPH()), "inputs");
    assert.equal(stage(claimed, COMPARE_GRAPH()), "fail");
  });
  test("1/2 on both sides: one common row with both contributors; only h runs, the check slot asks nothing", () => {
    const c = calculated(oneBodyClaim(generationRow(1, 2), generationRow(1, 2), generationRow(1, 2)), COMPARE_GRAPH());
    assert.equal(c.reads.length, 1);
    assert.deepEqual(c.reads[0]!.rows[0]!.contributors, [{ use: 0, row: 0 }, { use: 1, row: 0 }]);
    assert.deepEqual([c.uses[0]!.entry, c.uses[1]!.entry], [1, 0]);
    assert.deepEqual([1, 2].map((k) => c.instances[0]!.instructions[k]!.executed), [false, false]);
  });
  test("the Pointer control: both slot shapes by hand; two distinct rows in h and one row of v with both contributors", () => {
    assert.deepEqual([POINTERS_PROGRAM.length / 2, sha(POINTERS_PROGRAM)], [138, "c96d5b057f4d49f671ca48058bae98556ef2f60e6e348f324d025747a58533e9"]);
    const one = pointerClaim(false);
    const two = pointerClaim(true);
    assert.deepEqual([one.length / 2, sha(one)], [483, "9b4cf491a641436b0472ef1a4746d1b1187148dd53468e2623389236413195bb"]);
    assert.deepEqual([two.length / 2, sha(two)], [662, "36c967546544c82abb0d711420ccfc70727d39c2aca752afc29dfa17701ed10b"]);
    const graph = graphOf(POINTERS_PROGRAM, []);
    for (const [claim, uses, contributors] of [
      [one, 1, [[{ use: 0, row: 0 }], [{ use: 0, row: 1 }]]],
      [two, 2, [[{ use: 0, row: 0 }], [{ use: 1, row: 0 }]]],
    ] as const) {
      const c = calculated(claim, graph);
      const h = c.reads[0]!;
      assert.deepEqual([h.rows.length, h.contributions, c.uses.length], [2, 2, uses]);
      assert.deepEqual([c.reads[0]!.rows[0]!.contributors, c.reads[0]!.rows[1]!.contributors], contributors);
      const v = c.instances[0]!.instructions[1]!;
      assert.ok(v.executed && v.operation === "project");
      const links = v.run.links();
      assert.ok(links.kind === "project");
      assert.deepEqual(links.contributors, [[0, 1]]);
    }
  });
});

const D_SCOPE = (parent: number, boundary: string) => [parent, "D", boundary, []] as const;
const MAPS = [null, [[[2], 2, [[0]]]], [[[2], 2, [[1]]]]] as const;
const CHANGES = [null, [[[2], 3, [D_SCOPE(0, "03")]]], [[[2], 3, [D_SCOPE(1, "03")]]]] as const;
const BACK = [null, ...[0, 1].flatMap((p) => ["03", "04", "01"].map((b) => [[[2, 1], 1, [D_SCOPE(p, b)]]]))] as const;
const windowClaim = (base: BasisSpec, m: number, c: number, k: number) =>
  item({ ...base, restrictions: [...(MAPS[m] ?? []), ...(CHANGES[c] ?? []), ...(BACK[k] ?? [])] as never });
/**
 * The hand model of the calculation: the table's six body entries A, D, M at b and n (A misses
 * both, M hits both, D misses b and hits n), Window's read of catalog (A, M), then Parent's two
 * Compares with their effective slots. Each read visits its keys in order and its slot in order.
 */
type WName = "A" | "D" | "M";
const HITS: Record<WName, readonly [boolean, boolean]> = { A: [false, false], D: [false, true], M: [true, true] };
function windowModel(original: boolean, m: number, c: number, k: number) {
  const reads: { site: string; slot: readonly WName[]; keys: readonly number[] }[] = [];
  const read = (site: string, slot: readonly WName[], keys: readonly number[]) => {
    reads.push({ site, slot, keys });
    return keys.filter((x) => slot.some((nm) => HITS[nm][x]));
  };
  const ids = read("0", ["A", "M"], [0, 1]);
  let limited: number[] = [];
  if (!original) {
    const maps: readonly WName[] = m === 0 ? ["A", "M"] : m === 1 ? ["A"] : ["M"];
    const changes: readonly WName[] = c === 0 ? ["A", "M"] : ["D"];
    const check: readonly WName[] = k === 0 ? maps : ["D"];
    // out at [2,0]: look ← maps, check ← changes; back at [2,1]: look ← changes, check ← maps (or D).
    read("2/0/2", changes, read("2/0/0", maps, ids));
    limited = read("2/1/2", check, read("2/1/0", changes, ids));
  }
  const used = new Set<string>();
  let usesCount = 0;
  let misses = 0;
  let rows = 0;
  for (const r of reads) {
    for (const x of r.keys) for (const nm of r.slot) {
      used.add(`${nm}${x}`);
      usesCount += 1;
      if (!HITS[nm][x]) misses += 1;
    }
    rows += r.keys.filter((x) => r.slot.some((nm) => HITS[nm][x])).length;
  }
  const entries = original ? 4 : 6;
  const pass = used.size === entries && (original || sameRows(limited, [1]));
  return { pass, reads: reads.length, entries: used.size, uses: usesCount, misses, rows, limited, sites: reads };
}

describe("§19 how many paths really return n?", () => {
  const bases = lazyValue(() => (["both", "limited", "original"] as const).map((key) => {
    const w = WINDOW_ITEMS[key];
    const p = produce(windowInputs(w.answers));
    const b = checkItem(p.r, w.octets, w.digest);
    return { key, spec: inspectedSpec(b), item: b, log: p.log };
  }));
  test("by hand: 33 of 37 plausible inputs, four wrongly keep n; 161 reads, 196 entries, 452 uses, 216 misses, 236 rows; the passing concatenation", () => {
    const passing: string[] = [];
    let plausible = 0;
    let wrong = 0;
    const totals = { reads: 0, entries: 0, uses: 0, misses: 0, rows: 0 };
    for (const { key, spec } of bases()) {
      for (let m = 0; m < 3; m += 1) for (let c = 0; c < 3; c += 1) for (let k = 0; k < 7; k += 1) {
        if (!windowPasses(key === "original", m, c, k)) continue;
        plausible += 1;
        const model = windowModel(key === "original", m, c, k);
        if (!model.pass) {
          wrong += 1;
          // The wrong ones: maps holds A alone, changes is D, check is maps unchanged; limited loses n.
          assert.deepEqual([m, c > 0, k, model.limited, model.entries], [1, true, 0, [], 6]);
          continue;
        }
        passing.push(windowClaim(spec, m, c, k));
        totals.reads += model.reads;
        totals.entries += model.entries;
        totals.uses += model.uses;
        totals.misses += model.misses;
        totals.rows += model.rows;
      }
    }
    assert.deepEqual([plausible, wrong, passing.length], [37, 4, 33]);
    assert.deepEqual(totals, { reads: 161, entries: 196, uses: 452, misses: 216, rows: 236 });
    assert.deepEqual(concatenation(passing), [70_262, "5f5949d2a9cd8455fe21ff7a35df8e39dc281631b3427c8dc526bfd756483dae"]);
  });
  test("the witness agrees with each of the 37 decisions and with every count; no route runs after production", () => {
    const graph = WINDOW_GRAPH();
    const totals = { reads: 0, entries: 0, uses: 0, misses: 0, rows: 0 };
    for (const { key, spec, log } of bases()) {
      const calls = log.length;
      for (let m = 0; m < 3; m += 1) for (let c = 0; c < 3; c += 1) for (let k = 0; k < 7; k += 1) {
        if (!windowPasses(key === "original", m, c, k)) continue;
        const model = windowModel(key === "original", m, c, k);
        const inputs = inputsOf(windowClaim(spec, m, c, k), graph);
        const r = calculatedOrNull(inputs);
        assert.equal(r !== null, model.pass, `${key} ${m}${c}${k}`);
        if (r === null) continue;
        totals.reads += r.reads.length;
        totals.uses += r.uses.length;
        let entries = 0;
        for (let e = 0; e < model.entries; e += 1) if (r.entries[e]!.uses.length > 0) entries += 1;
        totals.entries += entries;
        for (let u = 0; u < r.uses.length; u += 1) if (useOf(r.uses[u], "read").rowCount === 0) totals.misses += 1;
        for (let x = 0; x < r.reads.length; x += 1) totals.rows += r.reads[x]!.rows.length;
        // Read sites in execution order, by the instance path and instruction.
        const sites = Array.from({ length: r.reads.length }, (_, x) => {
          const f = r.reads[x]!;
          return [...inputsInstance(r.inputs, f.instance).path, f.instruction].join("/");
        });
        assert.deepEqual(sites, model.sites.map((s) => s.site));
      }
      assert.equal(log.length, calls, "no route after production");
    }
    assert.deepEqual(totals, { reads: 161, entries: 196, uses: 452, misses: 216, rows: 236 });
  });
  test("the original items: eleven uses at the published positions; position 3 serves both derivations of D", () => {
    const POSITIONS: Record<string, number[]> = { "0": [0, 4, 1, 5], "2/0/0": [4, 5], "2/0/2": [2, 3], "2/1/0": [2, 3], "2/1/2": [3] };
    for (const { key, item: b } of bases()) {
      if (key === "original") continue;
      const c = calculated(b, WINDOW_GRAPH());
      const inputs = c.inputs;
      assert.equal(inputsInstances(inputs), 4);
      assert.equal(c.uses.length, 11);
      const got: Record<string, number[]> = {};
      for (let u = 0; u < 11; u += 1) {
        const f = useOf(c.uses[u], "read");
        const read = c.reads[f.read]!;
        const site = [...inputsInstance(inputs, read.instance).path, read.instruction].join("/");
        (got[site] ??= []).push(f.entry);
      }
      assert.deepEqual(got, POSITIONS);
      assert.deepEqual(c.entries[3]!.uses.map((u) => useOf(c.uses[u], "read").read), [2, 3, 4]);
      // limited is the second Compare's again, through Parent's back call and Window's ask.
      const ask = c.instances[0]!.instructions[2]!;
      assert.ok(ask.executed && ask.operation === "call");
      assert.equal(ask.child, 1);
      const back = c.instances[1]!.instructions[1]!;
      assert.ok(back.executed && back.operation === "call");
      assert.deepEqual([c.instances[3]!.results[0]!.output, c.instances[3]!.results[1]!.output], [0, 1]);
      assert.equal(back.ports[1], c.instances[3]!.results[1]!.value);
      assert.equal(c.instances[1]!.results[1]!.value, back.ports[1]);
      assert.equal(ask.ports[1], c.instances[1]!.results[1]!.value);
      // With limited alone h still runs at 0, because it produces ids.
      assert.equal(c.instances[0]!.instructions[0]!.executed, true);
    }
  });
});
