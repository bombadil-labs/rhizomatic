// Slice 4.14 (docs/alg2/4-14-endpoints.md), evidence 2: the six lab and three tool successes of
// vectors/alg2/basis.md §§11–12, produced by 4.10 from signed deliveries and calculated after
// transport with every route closed. The run is an independent witness of the same contract: each
// item's results, visits, judgments, fields, reads and entries by actual use must match it. The
// Restore decisions of vectors/alg2/program-bytes.md §13 and their reused Header are followed in
// both directions, and the two Loose omissions of §§12–13 fail at the first missing use.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import {
  calculateBasis, calculationCause, calculationCorrection, calculationCorrections, calculationDecision, calculationEndpointContributor, calculationEndpointElement, calculationEndpointRead,
  calculationEndpointReads, calculationEndpointRow, calculationEndpointUse, calculationEntryUses, calculationIncomingUse, calculationPair,
  calculationUse, calculationUseKind, calculationUses, calculationVertex, CalculationWork, type BasisCalculation,
} from "../src/calculation.ts";
import { correctionEndpoints, correctionFields, correctionJudgment, correctionRead, correctionStanding, correctionVisit, inspectCorrection } from "../src/correct.ts";
import { inspectStanding, standingTarget } from "../src/standing.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { runCorrection, runShared } from "../src/program.ts";
import { linkPosition } from "../src/produce.ts";
import { selectionGraph } from "../src/publication.ts";
import { sharedUse, sharedUseCount } from "../src/shared.ts";
import { encodeValue, inspectJudgment, type Value } from "../src/value.ts";
import { hex, sha, withdrawalMember } from "./basis-fixture.ts";
import { ma, mb, m as M_REF, n as N_REF } from "./hand.ts";
import { calculated, fresh, produce } from "./calculation-fixture.ts";
import { checkItem, runOf, type Inputs } from "./produce-fixture.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { CASE, CONNECT, bindOf as connectBind, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import { inspectedSpec } from "./basis-fixture.ts";
import { item } from "./inputs-fixture.ts";
import type { Call } from "./policy-fixture.ts";

const enc = (v: Value) => hex(encodeValue(v).bytes);

const ELEVEN: Record<"One" | "Two", Record<Snapshot, readonly [number, string]>> = {
  One: {
    start: [5806, "34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c"],
    withdraw: [7480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
    restore: [9244, "984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81"],
  },
  Two: {
    start: [5770, "529981f643925590e8a03bc55662a201e5cd975475986db834c39b65b780e51d"],
    withdraw: [7196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"],
    restore: [9208, "8a28b96b6f3f8c2a96b9bf64042813e585c876c6877c15c42704ff8e429fdce9"],
  },
};
const TWELVE: Record<"connect01" | "connect05" | "loose01", readonly [number, string]> = {
  connect01: [6827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e"],
  connect05: [8505, "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1"],
  loose01: [7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438"],
};

const ONE = hex(ONE_BYTES);
const TWO = hex(TWO_BYTES);
const lab = (name: "One" | "Two", snap: Snapshot): Inputs => ({
  selection: () => (name === "Two" ? selectionOf(TWO, [hex(POLICY)]) : selectionOf(ONE, [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)])),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"], level: "replay",
  table: (log) => labTableOf(labOf(snap), log as Call[]),
  assignments: bindOf(),
});
const tool = (which: keyof typeof TWELVE): Inputs => {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const root = which === "loose01" ? LOOSE : CONNECT;
  const uses = () => (which === "loose01" ? looseUses(c) : usesOf(c));
  return {
    selection: () => selectionOf(root, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
    table: (log) => looseTable(labFor(c, uses(), new Set()), log as Call[]), assignments: connectBind(),
  };
};

/** Every use's kind and table position, in global use order. */
function trace(c: BasisCalculation): [string, number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry : calculationEndpointUse(c, u).entry;
    return [kind, entry];
  });
}

/** Produce, check the published bytes, transport, calculate with routes closed, and compare with the run. */
function compared(o: Inputs, octets: number, digest: string) {
  const p = produce(o);
  const b = checkItem(p.r, octets, digest);
  const calls = p.log.length;
  const transported = hex(basisBytes(b));
  const c = calculated(transported, selectionGraph(o.selection()));
  assert.equal(p.log.length, calls, "no route after production");
  const run = runOf(p.r);
  // Entries by actual use: the run's shared uses, mapped to table positions, in the run's order.
  const shared = runShared(run);
  const theirs: [string, number][] = [];
  for (let u = 0; u < sharedUseCount(shared); u += 1) {
    const x = sharedUse(shared, u);
    theirs.push([x.kind, linkPosition(p.r.links!, x.entry)]);
  }
  assert.deepEqual(trace(c), theirs, "every use: its kind and table position");
  // Each correction: its ports, visits, every judgment and every field's read.
  for (let k = 0; k < calculationCorrections(c); k += 1) {
    const mine = calculationCorrection(c, k);
    const r = runCorrection(run, mine.instance, mine.instruction);
    assert.ok(r.executed);
    assert.deepEqual(mine.ports.map(enc), r.ports.map((x) => enc(x.value)), "ports");
    const fields = inspectCorrection(r.correction);
    assert.equal(mine.visits, fields.visits, "visits");
    for (let v = 0; v < mine.visits; v += 1) assert.equal(hex(calculationVertex(c, k, v).ref), hex(correctionVisit(r.correction, v)));
    // Standing at every reached vertex (4.15): by causes row on both sides, then at the vertex itself.
    const st = correctionStanding(r.correction);
    assert.equal(inspectStanding(st).targets, mine.reached);
    for (let row = 0; row < mine.reached; row += 1) {
      const ours = calculationCause(c, k, row);
      const theirs = standingTarget(st, row);
      assert.deepEqual([hex(ours.target), ours.standing], [hex(theirs.target), theirs.standing], "standing");
      assert.equal(calculationVertex(c, k, ours.vertex).standing, theirs.standing);
    }
    assert.equal(mine.pairs, fields.pairs, "pairs");
    for (let p = 0; p < mine.pairs; p += 1) {
      const x = calculationPair(c, k, p);
      const j = correctionJudgment(r.correction, x.decision);
      assert.ok(j !== null);
      const jf = inspectJudgment(j);
      assert.deepEqual([x.tests, x.winner, x.disposition], [jf.tests, jf.winner, jf.disposition], "judgment");
      const used = correctionFields(r.correction, x.decision);
      const selected = x.reads.flatMap((read, f) => (read === null ? [] : [[f, read] as const]));
      assert.equal(used.length, selected.length);
      used.forEach((u, i) => {
        const [, read] = selected[i]!;
        const ours = calculationEndpointRead(c, k, read);
        const run = correctionRead(r.correction, u.read);
        assert.deepEqual([read, ours.index, hex(ours.ref), enc(ours.value), enc(ours.union)], [u.read, run.index, hex(run.ref), enc(run.value), enc(run.union)]);
      });
    }
    for (let read = 0; read < mine.endpointReads; read++) {
      const x = calculationEndpointRead(c, k, read);
      for (let use = x.first; use < x.first + x.width; use++) {
        const n = calculationEndpointUse(c, use).rows;
        assert.equal(x.misses.includes(use), n === 0);
        for (let row = 0; row < n; row++) {
          const back = calculationEndpointContributor(c, use, row);
          assert.deepEqual([back.correction, back.read], [k, read]);
          const merged = calculationEndpointRow(c, k, read, back.unionRow);
          assert.ok(merged.contributors.some((p) => p.use === use && p.row === row));
          assert.equal(merged.element, back.element);
          assert.ok(calculationEndpointElement(c, k, read, back.element).includes(back.unionRow));
        }
      }
    }
    assert.equal(calculationEndpointReads(c, k), correctionEndpoints(r.correction)?.reads ?? 0, "endpoint reads");
  }
  return { p, b, c, run, transported };
}

describe("§11 the six lab successes after transport", () => {
  test("results, visits, judgments, fields and entries by actual use match each 4.10 run", () => {
    for (const name of ["One", "Two"] as const) {
      for (const snap of ["start", "withdraw", "restore"] as const) compared(lab(name, snap), ...ELEVEN[name][snap]);
    }
  });

  test("One at Withdraw reproduces member 52 exactly; its calculation equals that of member 52", () => {
    const { transported, c } = compared(lab("One", "withdraw"), ...ELEVEN.One.withdraw);
    assert.equal(transported, hex(withdrawalMember(52)));
    const direct = calculated(item(inspectedSpec(fresh(hex(withdrawalMember(52))))), selectionGraph(lab("One", "withdraw").selection()));
    assert.deepEqual(trace(direct), trace(c));
  });

  test("Restore: m → n reuses the body read at n of n → b; four new component uses and two incoming misses at m make 28; both directions", () => {
    const { c } = compared(lab("One", "restore"), ...ELEVEN.One.restore);
    const k = calculationCorrection(c, 0);
    assert.deepEqual([k.instruction, k.pairs, k.endpointReads, calculationUses(c) - 10], [24, 2, 5, 18]);
    assert.equal(calculationUses(c), 28);
    const [nb, mn] = [calculationPair(c, 0, 0), calculationPair(c, 0, 1)];
    assert.deepEqual([hex(nb.source), hex(nb.target), hex(mn.source), hex(mn.target)], [N_REF, mb, M_REF, N_REF]);
    // n → b reads body n (0), proof n (1), body b (2); m → n reads body m (3), proof m (4) and body n again.
    assert.deepEqual([nb.reads, mn.reads], [[0, 1, 2, null], [3, 4, 0, null]]);
    const shared = calculationEndpointRead(c, 0, 0);
    assert.deepEqual([shared.index, hex(shared.ref)], ["body", N_REF]);
    assert.deepEqual(shared.answers, [{ pair: 0, field: "sourceHeader" }, { pair: 1, field: "targetHeader" }]);
    // From the reused Header: its element, union rows and contributors, then each decision row and back.
    for (let el = 0; el < shared.elements; el += 1) {
      for (const row of calculationEndpointElement(c, 0, 0, el)) {
        const back = calculationEndpointRow(c, 0, 0, row);
        assert.equal(back.element, el);
        for (const { use } of back.contributors) {
          assert.equal(calculationEndpointUse(c, use).read, 0);
          assert.ok(calculationEntryUses(c, calculationEndpointUse(c, use).entry).includes(use));
        }
      }
    }
    for (const { pair } of shared.answers) {
      const d = calculationPair(c, 0, pair).decision;
      assert.equal(calculationDecision(c, 0, d), pair);
    }
    // Only four new component uses for m → n: body m and proof m in (M, A). Then incoming at m: two misses.
    const newUses = [calculationEndpointRead(c, 0, 3), calculationEndpointRead(c, 0, 4)].reduce((x, r) => x + r.width, 0);
    assert.equal(newUses, 4);
    const mVertex = Array.from({ length: k.reached }, (_, v) => calculationVertex(c, 0, v)).find((v) => hex(v.ref) === M_REF)!;
    assert.deepEqual([mVertex.uses, [0, 1].map((i) => calculationIncomingUse(c, mVertex.first + i).rows)], [2, [0, 0]]);
    void ma;
  });
});

describe("§12 the three tool successes after transport", () => {
  test("Connect at 01 and 05 and Loose at 01: results, visits, judgments, fields and entries by actual use match each run", () => {
    for (const which of ["connect01", "connect05", "loose01"] as const) compared(tool(which), ...TWELVE[which]);
  });

  test("Loose at 01 without either I(b) passes the input check and fails at the first missing use", () => {
    const { b, c } = compared(tool("loose01"), ...TWELVE.loose01);
    const spec = inspectedSpec(b);
    const graph = selectionGraph(tool("loose01").selection());
    for (const drop of [10, 17]) {
      // The use that asked entry `drop` in the full calculation, and every use before it.
      const uses = calculationEntryUses(c, drop);
      assert.equal(uses.length, 1);
      assert.equal(calculationUseKind(c, uses[0]!), "incoming");
      assert.equal(calculationIncomingUse(c, uses[0]!).instruction, 37);
      const r = checkBasisInputs(fresh(item({ ...spec, requests: spec.requests.filter((_, k) => k !== drop) })), graph);
      assert.ok(r.ok, "the prerequisites pass");
      const meter = new CalculationWork();
      assert.equal(calculateBasis(r.inputs, meter).ok, false);
      assert.deepEqual([meter.lookups, meter.misses, meter.fields], [uses[0]! + 1, 1, 0], `drop ${drop}`);
    }
    void sha;
  });
});
