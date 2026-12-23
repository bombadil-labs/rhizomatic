import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBasis, type BasisCalculation } from "../src/replay.ts";
import { ar, bs, hex, REF_KEY_T, sha, tx, unhex } from "./hand.ts";
import { valuePairHex } from "./invocation-fixture.ts";
import { calculated, fresh, inputsOf } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { pair } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import type { Ptr } from "./incoming-fixture.ts";
import { CHECK, CHECK_PARAMS, checkDecide, worldClaim, type World } from "./headers-fixture.ts";
import { checkBasisInputs } from "../src/replay.ts";
import {
  A, AA, B, C, C_ROWS, J, K, pClaim, pEntries, pModel, pPorts, pPositions, PX, SPLIT, SPLIT_RULE,
  splitDecide, splitWorld, srcHex, tOcc, tRef, unionHex, Z, HOST, hostClaim, KID, type PModel, type PWorld, type SrcRow,
} from "./pointers-fixture.ts";
import { trace, useOf } from "./helpers/calculations.ts";
import { enc } from "./helpers/values.ts";

const STANDALONE = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const ptr = (source: string, target: string, role: string, n: bigint, context: string | null = null): Ptr => ({ source, target, role, n, d: 1n, context });

/** A Split-family world with the act argument, calculated and compared with the model pair by pair. */
function checked(w: PWorld, act: boolean, prog = SPLIT): { c: BasisCalculation; m: PModel } {
  const m = pModel(w);
  assert.equal(m.cycle, false);
  const h = pClaim(w, prog, { act });
  const c = calculated(h, graphOf(prog, []));
  const table = pEntries(w, m);
  assert.deepEqual(trace(c), m.questions.map((q, i) => [q[0], pPositions(table, m.questions)[i]!]));
  m.pairs.forEach((p, i) => {
    const x = c.corrections[0]!.pairs[i]!;
    assert.deepEqual([hex(x.source), hex(x.target), x.tests, x.disposition, x.effective, x.sourceRead], [p.source, p.target, p.tests, p.disposition, p.effective, p.sourceRead]);
  });
  m.sourceReads.forEach((r, i) => {
    const x = c.corrections[0]!.sourceReads[i]!;
    assert.deepEqual([hex(x.ref), x.first, x.pairs, x.width], [r.ref, r.first, r.pairs, w.slots.u.length]);
    assert.equal(enc(x.union), unionHex(r.ref, r.union.map((u) => u.row)));
  });
  assert.deepEqual(c.corrections[0]!.ports.map(enc), pPorts(m).map((p, i) => STANDALONE + [SEEDS_T, CAUSES_T, DECISIONS_T][i] + p));
  return { c, m };
}
const split = (o: Partial<PWorld> & { act?: boolean }): PWorld => ({ ...splitWorld(o.act ?? true, "35"), decide: splitDecide(o.act ?? true), ...o });

describe("several sources in one visit, unequal slots, a self-pair, a dispute cycle and a later winning test", () => {
  test("two sources at one visit read in encounter order; S has two components, H one and P two", () => {
    // At A, z gives B (position 0) and C (position 1); aa gives C again. Each source has its own read.
    const w = split({
      D: [A], roles: ["s"], slots: { u: ["z", "aa"], h: ["aa"], p: ["z", "aa"] },
      incoming: { z: [ptr(B, A, "s", 0n), ptr(C, A, "s", 1n)], aa: [ptr(C, A, "s", 1n)] },
      sources: { z: { [B]: [C_ROWS[0]!], [C]: [C_ROWS[2]!] }, aa: { [C]: [C_ROWS[1]!, C_ROWS[2]!] } },
      proofs: { z: { [B]: [["00", K]] }, aa: { [C]: [["01", J]] } },
    });
    const { c, m } = checked(w, true);
    assert.deepEqual(m.sourceReads.map((r) => r.ref), [B, C]);
    // B's read: z has one row, aa a completed miss. C's read: z one row, aa two, union 2 rows.
    assert.deepEqual([c.corrections[0]!.sourceReads[0]!.misses.length, c.corrections[0]!.sourceReads[1]!.rows.length], [1, 2]);
    // The pair from B has signers {K}: test 2's pointer site finds no row.
    assert.deepEqual(c.corrections[0]!.pairs[0]!.sites[2]![0]!.hits, []);
    assert.deepEqual(m.questions[8], ["source", "z", "pointers", C]);
    assert.deepEqual(m.sourceReads[1]!.union.map((u) => u.from), [[[9, 0]], [[8, 0], [9, 1]]]);
    const back = { correction: useOf(c.uses[8], "source").correction, read: useOf(c.uses[8], "source").read, unionRow: useOf(c.uses[8], "source").rows[0]! };
    assert.deepEqual(back, { correction: 0, read: 1, unionRow: 1 });
    assert.deepEqual(c.corrections[0]!.sourceReads[1]!.rows[1]!.contributors, [{ use: 8, row: 0 }, { use: 9, row: 1 }]);
    for (const [r, read] of m.sourceReads.entries()) {
      for (const [row, u] of read.union.entries()) {
        for (const [use, local] of u.from) assert.deepEqual({ correction: useOf(c.uses[use], "source").correction, read: useOf(c.uses[use], "source").read, unionRow: useOf(c.uses[use], "source").rows[local]! }, { correction: 0, read: r, unionRow: row });
      }
    }
    // The full projected pointers question of use 8, with no revision: its table entry's name,
    // index and complete key pair, and the read's slot member and component.
    const use = useOf(c.uses[8], "source");
    const table = pEntries(w, m);
    const entry = table[use.entry]!;
    assert.deepEqual([entry.name, entry.index, entry.key], ["z", "pointers", pair(REF_KEY_T, ar(bs(C)))]);
    assert.deepEqual([use.correction, use.read, use.member, use.entry, use.rows.length], [0, 1, 0, pPositions(table, m.questions)[8], 1]);
    assert.deepEqual(c.corrections[0]!.sourceReads[1]!.components[use.member], use.component);
    const { key, ...question } = c.entries[use.entry]!.question;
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
    assert.deepEqual([hex(ok.c.corrections[0]!.pairs[0]!.source), hex(ok.c.corrections[0]!.pairs[0]!.target), ok.c.corrections[0]!.pairs[0]!.sourceRead], [A, A, 0]);
    // An Occurrence row and context c: dispute on itself, a cycle; no output comparison.
    const w = self([{ pos: 0n, role: "s", target: tOcc(A, 0), ctx: "c" }], false);
    const m = pModel(w);
    assert.equal(m.cycle, true);
    assert.equal(calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), graphOf(SPLIT, []))).ok, false);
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
    assert.equal(calculateBasis(inputsOf(pClaim(w, SPLIT, { act: false }), graphOf(SPLIT, []))).ok, false);
  });

  test("a later winning test keeps every earlier site's hits, and hits after the winner", () => {
    // false 35 at C → B: tests 0 and 1 fail, test 2 wins; test 0's pointer site still hits position 1.
    const { c } = checked(splitWorld(false, "35"), false);
    const x = c.corrections[0]!.pairs[1]!;
    assert.deepEqual([x.winner, x.tests, c.corrections[0]!.pairs[1]!.sites[0]![0]!.hits, c.corrections[0]!.pairs[1]!.sites[2]![0]!.hits], [2, [false, false, true], [0], [0, 1, 2]]);
    // At C → A test 1 wins; test 2's hits after it are kept.
    assert.deepEqual([c.corrections[0]!.pairs[0]!.winner, c.corrections[0]!.pairs[0]!.sites[2]![0]!.hits], [1, [0, 1, 2]]);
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
    const c = calculated(claim, graphOf(prog, []));
    // Sparse binding searches once for wanted among idle and wanted. It checks both test
    // roots and all five nodes of eq(field(field(row, p), role), param(wanted)).
    const k = c.corrections[0]!;
    assert.deepEqual([k.parameters.map(([nm]) => nm), k.pointers, k.sourceReads.length], [["wanted"], true, 1]);
    // Union order: 1 (d), 2 (x), 0 (s, Some): the d row is union row 0.
    assert.deepEqual([c.corrections[0]!.pairs[0]!.winner, c.corrections[0]!.pairs[0]!.sites[1]![0]!], [0, { kind: "pointer", hits: m.pairs[0]!.hits[0] }]);
    assert.deepEqual(m.pairs[0]!.hits[0], [0]);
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
    const c = calculated(worldClaim(w, CHECK), graphOf(CHECK, []));
    assert.deepEqual([c.corrections[0]!.pointers, c.corrections[0]!.sourceReads.length, c.corrections[0]!.pairs[0]!.sourceRead], [false, 0, null]);
  });
});

describe("empty seeds, empty roles, an idle correction", () => {
  test("no pair, no source question; the counters stay at zero", () => {
    for (const w of [split({ D: [] }), split({ roles: [] })]) {
      const m = pModel(w);
      assert.deepEqual([m.pairs.length, m.sourceReads.length], [0, 0]);
      const c = calculated(pClaim(w, SPLIT, { act: true }), graphOf(SPLIT, []));
      assert.deepEqual(c.corrections[0]!.sourceReads.length, 0);
    }
  });
});

describe("a pointers entry shared by an ordinary read, a second correction and a restricted child", () => {
  test("every use takes its own number; the child's slot position 0 projects component 1; offsets both ways", () => {
    const { claim, table, mr, mk } = hostClaim();
    // The child at B: C → B from aa; its union is aa's rows 2, 0; test 0 finds no Ref(B), test 1 no matching context; ignore.
    assert.deepEqual([mk.pairs.map((p) => p.disposition), mk.questions.length], [["ignore"], 6]);
    const c = calculated(claim, graphOf(HOST, [KID]));
    assert.equal(c.corrections.length, 3);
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
    const firsts = [0, 1, 2].map((k) => c.corrections[k]!.first);
    assert.deepEqual(firsts, [2, 17, 32]);
    assert.deepEqual(c.entries[aaPtr]!.uses, [1, 2 + 6, 17 + 6, 32 + 5]);
    // The child: instance 1, its S is the parent's position 1 (aa) at its own position 0.
    const kx = c.corrections[2]!;
    assert.deepEqual([kx.instance, kx.components.S, kx.sourceReads.length], [1, [1], 1]);
    const su = useOf(c.uses[37], "source");
    assert.deepEqual([su.correction, su.read, su.member, su.component, su.slot, su.instance], [2, 0, 0, 1, 0, 1]);
    // Global and local offsets both ways, for every correction and every kind.
    for (let k = 0; k < 3; k += 1) {
      const x = c.corrections[k]!;
      for (let i = 0; i < x.uses; i += 1) {
        const u = x.first + i;
        const kind = c.uses[u]!.kind;
        const owner = kind === "incoming" ? useOf(c.uses[u], "incoming").correction : kind === "endpoint" ? useOf(c.uses[u], "endpoint").correction
          : useOf(c.uses[u], "source").correction;
        assert.equal(owner, k);
      }
      for (let r = 0; r < x.sourceReads.length; r += 1) {
        const read = x.sourceReads[r]!;
        assert.deepEqual([read.first, read.width], [x.first + 5, x.components.S.length]);
        for (let j = 0; j < read.width; j += 1) {
          const back = useOf(c.uses[read.first + j], "source");
          assert.deepEqual([back.correction, back.read, back.member, back.component], [k, r, j, read.components[j]]);
          assert.deepEqual([back.rows.length, back.slot, back.instruction, back.instance], [2, x.slots.S, x.instruction, x.instance]);
          for (let row = 0; row < back.rows.length; row += 1) {
            const to = { correction: back.correction, read: back.read, unionRow: back.rows[row]! };
            assert.deepEqual([to.correction, to.read], [k, r]);
            assert.ok(read.rows[to.unionRow]!.contributors.some((q) => q.use === read.first + j && q.row === row));
          }
        }
      }
      // Each vertex's incoming block stays exact across the endpoint and source blocks between visits.
      for (let v = 0; v < x.visits; v += 1) {
        const vx = c.corrections[k]!.vertices[v]!;
        for (let i = 0; i < vx.uses; i += 1) assert.equal(useOf(c.uses[vx.first + i], "incoming").visit, v);
      }
    }
    assert.equal(c.uses[1]!.kind, "read");
    assert.equal(c.uses[37]!.kind, "source");
    // 38 uses over the 15 entries of the root table (the child's six questions are all among them): 23 reuses.
    assert.equal(table.length, 15);
  });
});

describe("positions, copies and sealed values", () => {
  test("out-of-range positions are undefined; mutating plain fields never changes a fresh calculation; Values stay sealed", () => {
    const { c } = checked(splitWorld(true, "35"), true);
    assert.equal(c.corrections[0]!.sourceReads[1], undefined);
    assert.equal(c.corrections[0]!.sourceReads[0]!.rows[3], undefined);
    assert.equal(c.corrections[0]!.pairs[0]!.sites[1]![2], undefined);
    assert.equal(c.corrections[0]!.pairs[0]!.sites[3], undefined);
    assert.equal(c.corrections[0]!.pairs[2], undefined);
    assert.equal(c.uses[0]!.kind, "incoming");
    assert.equal(c.uses[4]!.kind, "endpoint");
    assert.equal(c.uses[5]!.kind, "source");
    assert.equal(useOf(c.uses[5], "source").rows[2], undefined);
    assert.equal(c.uses[c.uses.length], undefined);
    const r = c.corrections[0]!.sourceReads[0]!;
    assert.deepEqual([hex(r.ref), r.components, r.pairs, r.misses], [C, [0, 1], [0, 1], []]);
    assert.ok(Object.isFrozen(r.union), "the sealed union stays frozen");
    const row = r.rows[2]!;
    assert.equal(row.contributors[0]!.use, 5);
    assert.deepEqual(c.corrections[0]!.pairs[0]!.sites[2]![0]!.hits, [0, 1, 2]);
    assert.ok(enc(row.pointer).endsWith(srcHex(C, C_ROWS[0]!)));
    r.ref.fill(0);
    assert.equal(hex(calculated(c.inputs, null).corrections[0]!.sourceReads[0]!.ref), C);
  });

  test("sourceReads[].slot reports a non-zero S slot ordinal", () => {
    const prog = program({
      params: CHECK_PARAMS.slice(1),
      slots: [decl.slot("h"), decl.slot("u"), decl.slot("p")],
      instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", SPLIT_RULE))],
      outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")), decl.out("decisions", DECISIONS_T, opd("fix", "decisions"))],
    });
    const w = splitWorld(true, "35");
    const m = pModel(w);
    const [sv, cs, ds] = pPorts(m);
    const claim = item({
      pin: sha(prog), publications: [], at: 5,
      args: [[0, pair(SEEDS_T, ar(ar(bs(A)), ar(bs(B))))], [1, pair("00", "f5")], [2, pair(ROLES_T, ar(ar(tx("d")), ar(tx("s"))))]],
      slots: [[AA], [Z, AA], [Z]], restrictions: [],
      requests: pEntries(w, m),
      outputs: record([["causes", CAUSES_T, cs], ["decisions", DECISIONS_T, ds], ["survivors", SEEDS_T, sv]]),
      candidates: record([]),
    });
    const c = calculated(claim, graphOf(prog, []));
    assert.deepEqual([c.corrections[0]!.slots.S, c.corrections[0]!.sourceReads[0]!.slot], [1, 1]);
  });
});
