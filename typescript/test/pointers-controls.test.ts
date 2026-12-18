// Slice 4.15 (docs/alg2/4-15-source-pointers.md), evidence 4: controls. Programs and claims come from
// the hand encoders of ./pointers-fixture.ts and its neighbours; every expected use, read, union,
// pair, hit, decision and standing comes from the hand model pModel, never from the witness.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { describe, test } from "node:test";
import {
  calculateBasis, calculationCorrection, calculationCorrections, calculationEndpointContributor, calculationEndpointUse, calculationEntryUses,
  calculationIncomingRow, calculationIncomingUse, calculationPair, calculationSite, calculationSourceContributor,
  calculationQuestion, calculationSourceRead, calculationSourceReads, calculationSourceRow, calculationSourceUse, calculationUse, calculationUseKind, calculationUses,
  calculationVertex, CalculationWork, type BasisCalculation,
} from "../src/calculation.ts";
import { calculationEvaluator, encodeValue, ExpressionWork, projectCalculationSource, ValueWork, type Value } from "../src/value.ts";
import { ar, bs, hex, REF_KEY_T, sha, tx, unhex } from "./hand.ts";
import { valuePairHex } from "./invocation-fixture.ts";
import { calculated, fresh, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { pair } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import type { Ptr } from "./incoming-fixture.ts";
import { CHECK, checkDecide, worldClaim, type World } from "./headers-fixture.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import {
  A, B, C, C_ROWS, J, K, pClaim, pEntries, pModel, pPorts, pPositions, PX, SPLIT,
  splitDecide, splitWorld, srcHex, tOcc, tRef, unionHex, Z, HOST, hostClaim, KID, type PModel, type PWorld, type SrcRow,
} from "./pointers-fixture.ts";

const enc = (v: Value) => hex(encodeValue(v).bytes);
const STANDALONE = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const ptr = (source: string, target: string, role: string, n: bigint, context: string | null = null): Ptr => ({ source, target, role, n, d: 1n, context });

/** Every use's kind and table position, in global use order. */
function trace(c: BasisCalculation): [string, number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry
      : kind === "endpoint" ? calculationEndpointUse(c, u).entry : calculationSourceUse(c, u).entry;
    return [kind, entry];
  });
}
/** A Split-family world with the act argument, calculated and compared with the model pair by pair. */
function checked(w: PWorld, act: boolean, prog = SPLIT): { c: BasisCalculation; m: PModel; meter: CalculationWork } {
  const m = pModel(w);
  assert.equal(m.cycle, false);
  const meter = new CalculationWork();
  const h = pClaim(w, prog, { act });
  const c = calculated(h, graphOf(prog, []), meter);
  const table = pEntries(w, m);
  assert.deepEqual(trace(c), m.questions.map((q, i) => [q[0], pPositions(table, m.questions)[i]!]));
  m.pairs.forEach((p, i) => {
    const x = calculationPair(c, 0, i);
    assert.deepEqual([hex(x.source), hex(x.target), x.tests, x.disposition, x.effective, x.sourceRead], [p.source, p.target, p.tests, p.disposition, p.effective, p.sourceRead]);
  });
  m.sourceReads.forEach((r, i) => {
    const x = calculationSourceRead(c, 0, i);
    assert.deepEqual([hex(x.ref), x.first, x.pairs, x.width], [r.ref, r.first, r.pairs, w.slots.u.length]);
    assert.equal(enc(x.union), unionHex(r.ref, r.union.map((u) => u.row)));
  });
  assert.deepEqual(calculationCorrection(c, 0).ports.map(enc), pPorts(m).map((p, i) => STANDALONE + [SEEDS_T, CAUSES_T, DECISIONS_T][i] + p));
  return { c, m, meter };
}
const split = (o: Partial<PWorld> & { act?: boolean }): PWorld => ({ ...splitWorld(o.act ?? true, "35"), decide: splitDecide(o.act ?? true), ...o });

// ---------------------------------------------------------------------------------------------
// Shapes

describe("several sources in one visit, unequal slots, a self-pair, a dispute cycle and a later winning test", () => {
  test("two sources at one visit read in encounter order; S has two components, H one and P two", () => {
    // At A, z gives B (position 0) and C (position 1); aa gives C again. Each source has its own read.
    const w = split({
      D: [A], roles: ["s"], slots: { u: ["z", "aa"], h: ["aa"], p: ["z", "aa"] },
      incoming: { z: [ptr(B, A, "s", 0n), ptr(C, A, "s", 1n)], aa: [ptr(C, A, "s", 1n)] },
      sources: { z: { [B]: [C_ROWS[0]!], [C]: [C_ROWS[2]!] }, aa: { [C]: [C_ROWS[1]!, C_ROWS[2]!] } },
      proofs: { z: { [B]: [["00", K]] }, aa: { [C]: [["01", J]] } },
    });
    const { c, m, meter } = checked(w, true);
    assert.deepEqual(m.sourceReads.map((r) => r.ref), [B, C]);
    assert.deepEqual([meter.sourceReads, meter.sourceReuses, meter.sourceUses, meter.endpointReads], [2, 0, 4, 2]);
    // B's read: z has one row, aa a completed miss. C's read: z one row, aa two, union 2 rows.
    assert.deepEqual([calculationSourceRead(c, 0, 0).misses.length, calculationSourceRead(c, 0, 1).rows], [1, 2]);
    // The pair from B has signers {K}: test 2's pointer site finds no row.
    assert.deepEqual(calculationSite(c, 0, 0, 2, 0).hits, []);
    // Carried from the 4.15 review (docs/alg2/4-16-replay-reader.md, evidence 5): each source
    // contributor goes back to its own read and union row, never read 0's. By the model, use 8 is
    // z's pointers of C, the first member of C's read (read 1). z's only row there is C_ROWS[2]; in
    // C's union, C_ROWS[1] (position 1) is row 0 and C_ROWS[2] (position 2) row 1, shared with aa's row 1.
    assert.deepEqual(m.questions[8], ["source", "z", "pointers", C]);
    assert.deepEqual(m.sourceReads[1]!.union.map((u) => u.from), [[[9, 0]], [[8, 0], [9, 1]]]);
    const back = calculationSourceContributor(c, 8, 0);
    assert.deepEqual(back, { correction: 0, read: 1, unionRow: 1 });
    assert.deepEqual(calculationSourceRow(c, 0, 1, 1).contributors, [{ use: 8, row: 0 }, { use: 9, row: 1 }]);
    for (const [r, read] of m.sourceReads.entries()) {
      for (const [row, u] of read.union.entries()) {
        for (const [use, local] of u.from) assert.deepEqual(calculationSourceContributor(c, use, local), { correction: 0, read: r, unionRow: row });
      }
    }
    // The full projected pointers question of use 8, with no revision: its table entry's name,
    // index and complete key pair, and the read's slot member and component.
    const use = calculationSourceUse(c, 8);
    const table = pEntries(w, m);
    const entry = table[use.entry]!;
    assert.deepEqual([entry.name, entry.index, entry.key], ["z", "pointers", pair(REF_KEY_T, ar(bs(C)))]);
    assert.deepEqual([use.correction, use.read, use.member, use.entry, use.rows], [0, 1, 0, pPositions(table, m.questions)[8], 1]);
    assert.deepEqual(calculationSourceRead(c, 0, 1).components[use.member], use.component);
    const { key, ...question } = calculationQuestion(c, use.entry);
    assert.equal(valuePairHex(key), entry.key);
    const text = { kind: "text" };
    assert.deepEqual(question, {
      component: 0, name: "z", source: Uint8Array.of(0x4d), boundary: Uint8Array.of(1), cutoffs: [],
      at: 5n, profile: "preview.1", index: "pointers", issuers: [{ key: unhex(K), spoke: true }], qualification: 1,
      schema: { kind: "set", of: { kind: "record", fields: [
        ["key", { kind: "record", fields: [["ref", { kind: "ref" }]] }],
        ["value", { kind: "record", fields: [
          ["context", { kind: "option", of: text }], ["position", { kind: "number" }],
          ["ref", { kind: "ref" }], ["role", text], ["target", { kind: "target" }],
        ] }],
      ] } },
    });
  });

  test("a self-pair reads pointers of its own target once; an ignored self-pair passes and an admitted one is a cycle", () => {
    const self = (rows: readonly SrcRow[], act: boolean) => split({
      act, D: [A], roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] }, incoming: { z: [ptr(A, A, "s", 0n, "c")] },
      sources: { z: { [A]: rows } }, proofs: { z: { [A]: [["00", K]] } },
    });
    // No Occurrence row and act false: test 2 ignores (signers {K}, the left arm suffices).
    const ok = checked(self([{ pos: 0n, role: "s", target: tRef(A), ctx: "c" }], false), false);
    assert.deepEqual([hex(calculationPair(ok.c, 0, 0).source), hex(calculationPair(ok.c, 0, 0).target), calculationPair(ok.c, 0, 0).sourceRead], [A, A, 0]);
    // An Occurrence row and context c: dispute on itself, a cycle; no output comparison.
    const w = self([{ pos: 0n, role: "s", target: tOcc(A, 0), ctx: "c" }], false);
    const m = pModel(w);
    assert.equal(m.cycle, true);
    const meter = new CalculationWork();
    assert.equal(calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), graphOf(SPLIT, [])), meter).ok, false);
    assert.deepEqual([meter.cycles, meter.fields, meter.sourceReads, meter.pairs], [1, 0, 1, 1]);
  });

  test("a dispute cycle across two targets, through two source reads", () => {
    const w = split({
      act: false, D: [A], roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] },
      incoming: { z: [ptr(B, A, "s", 0n, "c"), ptr(A, B, "s", 0n, "c")] },
      sources: { z: { [A]: [{ pos: 1n, role: "x", target: tOcc(B, 0), ctx: null }], [B]: [{ pos: 1n, role: "x", target: tOcc(A, 0), ctx: null }] } },
      proofs: { z: {} },
    });
    const m = pModel(w);
    assert.deepEqual([m.cycle, m.pairs.map((p) => p.disposition), m.sourceReads.map((r) => r.ref)], [true, ["dispute", "dispute"], [B, A]]);
    const meter = new CalculationWork();
    assert.equal(calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), graphOf(SPLIT, [])), meter).ok, false);
    assert.deepEqual([meter.cycles, meter.fields, meter.sourceReads, meter.pairs, meter.visits], [1, 0, 2, 2, 0]);
  });

  test("a later winning test keeps every earlier site's hits, and hits after the winner", () => {
    // false 35 at C → B: tests 0 and 1 fail, test 2 wins; test 0's pointer site still hits position 1.
    const { c } = checked(splitWorld(false, "35"), false);
    const x = calculationPair(c, 0, 1);
    assert.deepEqual([x.winner, x.tests, calculationSite(c, 0, 1, 0, 0).hits, calculationSite(c, 0, 1, 2, 0).hits], [2, [false, false, true], [0], [0, 1, 2]]);
    // At C → A test 1 wins; test 2's hits after it are kept.
    assert.deepEqual([calculationPair(c, 0, 0).winner, calculationSite(c, 0, 0, 2, 0).hits], [1, [0, 1, 2]]);
  });
});

describe("a sparse parameter used only in a skipped pointer predicate; a rule with no source site", () => {
  test("the parameter is bound at the root and its predicate runs on every source row", () => {
    const rule = ruleOf([[RX.bool(true), "ignore"], [PX.pointer(PX.eq(PX.pf("role"), RX.param("wanted"))), "dispute"]], "ignore");
    const prog = program({
      params: [decl.param("D", "relation", SEEDS_T), decl.param("idle", "value", "00"), decl.param("roles", "relation", ROLES_T), decl.param("wanted", "value", "02")],
      slots: [decl.slot("u"), decl.slot("h"), decl.slot("p")],
      instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", rule))],
      outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors"))],
    });
    const w: PWorld = {
      D: [A], roles: ["s"], slots: { u: ["z"], h: ["z"], p: ["z"] }, incoming: { z: [ptr(C, A, "s", 0n)] }, sources: { z: { [C]: C_ROWS } },
      mask: 0, pointers: true, kinds: ["pointer"], dispositions: ["ignore", "dispute"], fallback: "ignore",
      decide: (x) => ({ tests: [true, x.union!.some((u) => u.row.role === "d")], hits: [x.union!.flatMap((u, i) => (u.row.role === "d" ? [i] : []))] }),
    };
    const m = pModel(w);
    const claim = item({
      pin: sha(prog), publications: [], at: 5,
      args: [[0, pair(SEEDS_T, ar(ar(bs(A))))], [2, pair(ROLES_T, ar(ar(tx("s"))))], [3, pair("02", tx("d"))]],
      slots: [[Z], [Z], [Z]], restrictions: [], requests: pEntries(w, m),
      outputs: record([["survivors", SEEDS_T, pPorts(m)[0]]]), candidates: record([]),
    });
    const meter = new CalculationWork();
    const c = calculated(claim, graphOf(prog, []), meter);
    // Sparse binding searches once for wanted among idle and wanted. It checks both test
    // roots and all five nodes of eq(field(field(row, p), role), param(wanted)).
    assert.equal(meter.expression.lookups, 1 + 2 + 5);
    const k = calculationCorrection(c, 0);
    assert.deepEqual([k.parameters.map(([nm]) => nm), k.pointers, k.sourceReads], [["wanted"], true, 1]);
    // Union order: 1 (d), 2 (x), 0 (s, Some): the d row is union row 0.
    assert.deepEqual([calculationPair(c, 0, 0).winner, calculationSite(c, 0, 0, 1, 0)], [0, { kind: "pointer", hits: m.pairs[0]!.hits[0] }]);
    assert.deepEqual(m.pairs[0]!.hits[0], [0]);
    // The parameter is demanded: a Basis without it fails the 4.11 input check before any calculation.
    const without = item({
      pin: sha(prog), publications: [], at: 5, args: [[0, pair(SEEDS_T, ar(ar(bs(A))))], [2, pair(ROLES_T, ar(ar(tx("s"))))]],
      slots: [[Z], [Z], [Z]], restrictions: [], requests: pEntries(w, m), outputs: record([["survivors", SEEDS_T, pPorts(m)[0]]]), candidates: record([]),
    });
    assert.equal(checkBasisInputs(fresh(without), graphOf(prog, [])).ok, false);
  });

  test("Check (4.14) has no source site: no source question, no source read, sourceRead null", () => {
    const s = (source: string, target: string, n: bigint) => ({ source, target, role: "s", n, d: 1n, context: null });
    const w: World = { D: [A], act: true, slots: { u: ["z"], h: ["aa", "z"], p: ["z", "aa"] }, pointers: { z: [s(B, A, 1n)] },
      bodies: { aa: [A, B], z: [] }, proofs: { z: {}, aa: {} }, mask: 15, decide: checkDecide(true) };
    const meter = new CalculationWork();
    const c = calculated(worldClaim(w, CHECK), graphOf(CHECK, []), meter);
    assert.deepEqual([calculationCorrection(c, 0).pointers, calculationSourceReads(c, 0), calculationPair(c, 0, 0).sourceRead], [false, 0, null]);
    assert.deepEqual([meter.sourcePairs, meter.sourceReads, meter.sourceUses, meter.pointerRuns], [0, 0, 0, 0]);
  });
});

describe("empty seeds, empty roles, an idle correction", () => {
  test("no pair, no source question; the counters stay at zero", () => {
    for (const w of [split({ D: [] }), split({ roles: [] })]) {
      const m = pModel(w);
      assert.deepEqual([m.pairs.length, m.sourceReads.length], [0, 0]);
      const meter = new CalculationWork();
      const c = calculated(pClaim(w, SPLIT, { act: true }), graphOf(SPLIT, []), meter);
      assert.deepEqual([calculationCorrection(c, 0).sourceReads, meter.sourcePairs, meter.sourceUses, meter.lookups], [0, 0, 0, m.questions.length]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// One pointers entry shared by an ordinary read, two corrections and a restricted child

describe("a pointers entry shared by an ordinary read, a second correction and a restricted child", () => {
  test("every use takes its own number; the child's slot position 0 projects component 1; offsets both ways", () => {
    const { claim, table, mr, mk } = hostClaim();
    // The child at B: C → B from aa; its union is aa's rows 2, 0; test 0 finds no Ref(B), test 1 no matching context; ignore.
    assert.deepEqual([mk.pairs.map((p) => p.disposition), mk.questions.length], [["ignore"], 6]);
    const meter = new CalculationWork();
    const c = calculated(claim, graphOf(HOST, [KID]), meter);
    assert.equal(calculationCorrections(c), 3);
    const at = (q: readonly (readonly [string, string, string, string])[]) => pPositions(table, q as never);
    const expected = [
      ...at([["source", "z", "pointers", C], ["source", "aa", "pointers", C]]).map((e) => ["read", e] as [string, number]),
      ...at(mr.questions).map((e, i) => [mr.questions[i]![0], e] as [string, number]),
      ...at(mr.questions).map((e, i) => [mr.questions[i]![0], e] as [string, number]),
      ...at(mk.questions).map((e, i) => [mk.questions[i]![0], e] as [string, number]),
    ];
    assert.deepEqual(trace(c), expected);
    // aa's pointers(C) entry: the read's use 1, each root correction's use 6 (local), the child's source use.
    const aaPtr = at([["source", "aa", "pointers", C]])[0]!;
    const firsts = [0, 1, 2].map((k) => calculationCorrection(c, k).first);
    assert.deepEqual(firsts, [2, 17, 32]);
    assert.deepEqual(calculationEntryUses(c, aaPtr), [1, 2 + 6, 17 + 6, 32 + 5]);
    // The child: instance 1, its S is the parent's position 1 (aa) at its own position 0.
    const kx = calculationCorrection(c, 2);
    assert.deepEqual([kx.instance, kx.components.S, kx.sourceReads], [1, [1], 1]);
    const su = calculationSourceUse(c, 37);
    assert.deepEqual([su.correction, su.read, su.member, su.component, su.slot, su.instance], [2, 0, 0, 1, 0, 1]);
    // Global and local offsets both ways, for every correction and every kind.
    for (let k = 0; k < 3; k += 1) {
      const x = calculationCorrection(c, k);
      for (let i = 0; i < x.uses; i += 1) {
        const u = x.first + i;
        const kind = calculationUseKind(c, u);
        const owner = kind === "incoming" ? calculationIncomingUse(c, u).correction : kind === "endpoint" ? calculationEndpointUse(c, u).correction
          : calculationSourceUse(c, u).correction;
        assert.equal(owner, k);
      }
      for (let r = 0; r < x.sourceReads; r += 1) {
        const read = calculationSourceRead(c, k, r);
        assert.deepEqual([read.first, read.width], [x.first + 5, x.components.S.length]);
        for (let j = 0; j < read.width; j += 1) {
          const back = calculationSourceUse(c, read.first + j);
          assert.deepEqual([back.correction, back.read, back.member, back.component], [k, r, j, read.components[j]]);
          assert.deepEqual([back.rows, back.slot, back.instruction, back.instance], [2, x.slots.S, x.instruction, x.instance]);
          for (let row = 0; row < back.rows; row += 1) {
            const to = calculationSourceContributor(c, read.first + j, row);
            assert.deepEqual([to.correction, to.read], [k, r]);
            assert.ok(calculationSourceRow(c, k, r, to.unionRow).contributors.some((q) => q.use === read.first + j && q.row === row));
          }
        }
      }
      // Each vertex's incoming block stays exact across the endpoint and source blocks between visits.
      for (let v = 0; v < x.visits; v += 1) {
        const vx = calculationVertex(c, k, v);
        for (let i = 0; i < vx.uses; i += 1) assert.equal(calculationIncomingUse(c, vx.first + i).visit, v);
      }
    }
    // The ordinary read's own use of the shared entry is not a source use, and the reverse.
    assert.throws(() => calculationSourceUse(c, 1), TypeError);
    assert.throws(() => calculationUse(c, 37), TypeError);
    // 38 uses over the 15 entries of the root table (the child's six questions are all among them): 23 reuses.
    assert.equal(table.length, 15);
    assert.deepEqual([meter.reads, meter.corrections, meter.sourceReads, meter.hits, meter.reuses], [1, 3, 3, 15, 2 + 15 + 15 + 6 - 15]);
  });
});

// ---------------------------------------------------------------------------------------------
// Handles, copies, positions and direct imports

describe("handles, positions, copies and direct imports", () => {
  test("RangeError for bad positions, TypeError for forged handles and wrong use kinds; copies fresh; sealed Values shared", () => {
    const { c } = checked(splitWorld(true, "35"), true);
    const forged = Object.create(Object.getPrototypeOf(c)) as BasisCalculation;
    for (const h of [forged, new Proxy(c, {}), {} as BasisCalculation]) {
      assert.throws(() => calculationSourceRead(h, 0, 0), TypeError);
      assert.throws(() => calculationSourceReads(h, 0), TypeError);
      assert.throws(() => calculationSourceRow(h, 0, 0, 0), TypeError);
      assert.throws(() => calculationSourceUse(h, 5), TypeError);
      assert.throws(() => calculationSourceContributor(h, 5, 0), TypeError);
      assert.throws(() => calculationSite(h, 0, 0, 0, 0), TypeError);
    }
    for (const bad of [-1, 1, 0.5, NaN]) assert.throws(() => calculationSourceRead(c, 0, bad), RangeError);
    assert.throws(() => calculationSourceRow(c, 0, 0, 3), RangeError);
    assert.throws(() => calculationSite(c, 0, 0, 1, 2), RangeError);
    assert.throws(() => calculationSite(c, 0, 0, 3, 0), RangeError);
    assert.throws(() => calculationSite(c, 0, 2, 0, 0), RangeError);
    // Wrong use kinds: an incoming (0), an endpoint (4) and a source (5) use.
    assert.throws(() => calculationSourceUse(c, 0), TypeError);
    assert.throws(() => calculationSourceUse(c, 4), TypeError);
    assert.throws(() => calculationSourceContributor(c, 4, 0), TypeError);
    assert.throws(() => calculationEndpointUse(c, 5), TypeError);
    assert.throws(() => calculationIncomingUse(c, 5), TypeError);
    assert.throws(() => calculationIncomingRow(c, 5, 0), TypeError);
    assert.throws(() => calculationEndpointContributor(c, 5, 0), TypeError);
    assert.throws(() => calculationSourceContributor(c, 5, 2), RangeError);
    assert.throws(() => calculationSourceUse(c, calculationUses(c)), RangeError);
    // Fresh copies.
    const r = calculationSourceRead(c, 0, 0);
    r.ref.fill(0);
    r.components.push(9);
    r.pairs.pop();
    r.misses.push(1);
    const again = calculationSourceRead(c, 0, 0);
    assert.deepEqual([hex(again.ref), again.components, again.pairs, again.misses], [C, [0, 1], [0, 1], []]);
    assert.equal(again.union, r.union, "the sealed union is shared");
    const row = calculationSourceRow(c, 0, 0, 2);
    (row.contributors[0] as { use: number }).use = 99;
    assert.equal(calculationSourceRow(c, 0, 0, 2).contributors[0]!.use, 5);
    assert.equal(calculationSourceRow(c, 0, 0, 2).pointer, row.pointer, "one Pointer Value per union row");
    const site = calculationSite(c, 0, 0, 2, 0);
    site.hits.pop();
    assert.deepEqual(calculationSite(c, 0, 0, 2, 0).hits, [0, 1, 2]);
    assert.ok(enc(row.pointer).endsWith(srcHex(C, C_ROWS[0]!)));
  });

  test("direct helper imports expose no source projection, evaluator or judgment without the calculation's key", () => {
    const vm = new ValueWork();
    const { c } = checked(splitWorld(true, "35"), true);
    const union = calculationSourceRead(c, 0, 0).union;
    assert.throws(() => projectCalculationSource(undefined, union, vm), TypeError);
    assert.throws(() => projectCalculationSource(Symbol("basis calculation"), union, vm), TypeError);
    assert.throws(() => calculationEvaluator(Symbol("basis calculation"), new ExpressionWork(), 1, 1), TypeError);
  });

  test("every source module loads first in a fresh process and then calculates true 35 of §28", () => {
    const base = new URL("../src/", import.meta.url);
    const names = [
      ...readdirSync(base).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3)),
      ...readdirSync(new URL("internal/", base)).filter((f) => f.endsWith(".ts")).map((f) => "internal/" + f.slice(0, -3)),
    ];
    assert.ok(names.length > 40);
    const claim = pClaim(splitWorld(true, "35"), SPLIT, { act: true });
    const fixture = new URL("./restrictions-helpers.ts", import.meta.url);
    const inputsFixture = new URL("./inputs-fixture.ts", import.meta.url);
    for (const first of names) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(base)}));
        await load(${JSON.stringify(first)});
        const { calculateBasis, calculationSourceRead, calculationPair } = await load("calculation");
        const { checkBasisInputs } = await load("inputs");
        const { graphOf } = await import(${JSON.stringify(fixture.href)});
        const { fresh } = await import(${JSON.stringify(inputsFixture.href)});
        const r = checkBasisInputs(fresh(${JSON.stringify(claim)}), graphOf(${JSON.stringify(SPLIT)}, []));
        if (!r.ok) throw new Error("inputs");
        const out = calculateBasis(r.inputs);
        if (!out.ok || calculationSourceRead(out.calculation, 0, 0).rows !== 3 || calculationPair(out.calculation, 0, 1).sourceRead !== 0) throw new Error("calculation");
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
