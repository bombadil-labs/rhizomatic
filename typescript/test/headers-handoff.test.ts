import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/replay.ts";
import { calculateBasis } from "../src/replay.ts";
import { correctionStanding } from "./helpers/correct.ts";
import { inspectStanding, standingTarget } from "../src/internal/standing-handle.ts";
import { checkBasisInputs } from "../src/replay.ts";

import { linkPosition } from "../src/replay.ts";
import { selectionGraph } from "../src/program.ts";

import { hex, sha, withdrawalMember } from "./basis-fixture.ts";
import { ma, mb, m as M_REF, n as N_REF } from "./hand.ts";
import { calculated, fresh, produce } from "./calculation-fixture.ts";
import { checkItem, runOf, type Inputs } from "./produce-fixture.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { CASE, CONNECT, bindOf as connectBind, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import { inspectedSpec } from "./basis-fixture.ts";
import { item } from "./inputs-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { ELEVEN, ONE, TWO } from "./helpers/snapshots.ts";
import { trace, useOf } from "./helpers/calculations.ts";
import { enc } from "./helpers/values.ts";
import { inspectJudgment } from "./helpers/value-runners.ts";
import { correctionEndpoints, correctionFields, correctionJudgment, correctionRead, correctionVisit, inspectCorrection } from "./helpers/correct.ts";
import { sharedUse, sharedUseCount } from "./helpers/shared.ts";
import { runCorrection, runShared } from "./helpers/program-run.ts";

const TWELVE: Record<"connect01" | "connect05" | "loose01", readonly [number, string]> = {
  connect01: [6827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e"],
  connect05: [8505, "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1"],
  loose01: [7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438"],
};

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
  for (let k = 0; k < c.corrections.length; k += 1) {
    const mine = c.corrections[k]!;
    const r = runCorrection(run, mine.instance, mine.instruction);
    assert.ok(r.executed);
    assert.deepEqual(mine.ports.map(enc), r.ports.map((x) => enc(x.value)), "ports");
    const fields = inspectCorrection(r.correction);
    assert.equal(mine.visits, fields.visits, "visits");
    for (let v = 0; v < mine.visits; v += 1) assert.equal(hex(c.corrections[k]!.vertices[v]!.ref), hex(correctionVisit(r.correction, v)));
    const st = correctionStanding(r.correction);
    assert.equal(inspectStanding(st).targets, mine.vertices.length);
    for (let row = 0; row < mine.vertices.length; row += 1) {
      const ours = c.corrections[k]!.causes[row]!;
      const theirs = standingTarget(st, row);
      assert.deepEqual([hex(ours.target), ours.standing], [hex(theirs.target), theirs.standing], "standing");
      assert.equal(c.corrections[k]!.vertices[ours.vertex]!.standing, theirs.standing);
    }
    assert.equal(mine.pairs.length, fields.pairs, "pairs");
    for (let p = 0; p < mine.pairs.length; p += 1) {
      const x = c.corrections[k]!.pairs[p]!;
      const j = correctionJudgment(r.correction, x.decision);
      assert.ok(j !== null);
      const jf = inspectJudgment(j);
      assert.deepEqual([x.tests, x.winner, x.disposition], [jf.tests, jf.winner, jf.disposition], "judgment");
      const used = correctionFields(r.correction, x.decision);
      const selected = x.reads.flatMap((read, f) => (read === null ? [] : [[f, read] as const]));
      assert.equal(used.length, selected.length);
      used.forEach((u, i) => {
        const [, read] = selected[i]!;
        const ours = c.corrections[k]!.endpointReads[read]!;
        const run = correctionRead(r.correction, u.read);
        assert.deepEqual([read, ours.index, hex(ours.ref), enc(ours.value), enc(ours.union)], [u.read, run.index, hex(run.ref), enc(run.value), enc(run.union)]);
      });
    }
    for (let read = 0; read < mine.endpointReads.length; read++) {
      const x = mine.endpointReads[read]!;
      for (let use = x.first; use < x.first + x.width; use++) {
        const eu = useOf(c.uses[use], "endpoint");
        const n = eu.rows.length;
        assert.equal(x.misses.includes(use), n === 0);
        for (let row = 0; row < n; row++) {
          const back = { correction: eu.correction, read: eu.read, ...eu.rows[row]! };
          assert.deepEqual([back.correction, back.read], [k, read]);
          const merged = c.corrections[k]!.endpointReads[read]!.rows[back.unionRow]!;
          assert.ok(merged.contributors.some((p) => p.use === use && p.row === row));
          assert.equal(merged.element, back.element);
          assert.ok(c.corrections[k]!.endpointReads[read]!.elements[back.element]!.includes(back.unionRow));
        }
      }
    }
    assert.equal(c.corrections[k]!.endpointReads.length, correctionEndpoints(r.correction)?.reads ?? 0, "endpoint reads");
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
    const k = c.corrections[0]!;
    assert.deepEqual([k.instruction, k.pairs.length, k.endpointReads.length, c.uses.length - 10], [24, 2, 5, 18]);
    assert.equal(c.uses.length, 28);
    const [nb, mn] = [c.corrections[0]!.pairs[0]!, c.corrections[0]!.pairs[1]!];
    assert.deepEqual([hex(nb.source), hex(nb.target), hex(mn.source), hex(mn.target)], [N_REF, mb, M_REF, N_REF]);
    // n → b reads body n (0), proof n (1), body b (2); m → n reads body m (3), proof m (4) and body n again.
    assert.deepEqual([nb.reads, mn.reads], [[0, 1, 2, null], [3, 4, 0, null]]);
    const shared = c.corrections[0]!.endpointReads[0]!;
    assert.deepEqual([shared.index, hex(shared.ref)], ["body", N_REF]);
    assert.deepEqual(shared.answers, [{ pair: 0, field: "sourceHeader" }, { pair: 1, field: "targetHeader" }]);
    // From the reused Header: its element, union rows and contributors, then each decision row and back.
    for (let el = 0; el < shared.elements.length; el += 1) {
      for (const row of shared.elements[el]!) {
        const back = shared.rows[row]!;
        assert.equal(back.element, el);
        for (const { use } of back.contributors) {
          assert.equal(useOf(c.uses[use], "endpoint").read, 0);
          assert.ok(c.entries[c.uses[use]!.entry]!.uses.includes(use));
        }
      }
    }
    for (const { pair } of shared.answers) {
      const d = c.corrections[0]!.pairs[pair]!.decision;
      assert.equal(c.corrections[0]!.decisions[d]!, pair);
    }
    // Only four new component uses for m → n: body m and proof m in (M, A). Then incoming at m: two misses.
    const newUses = [c.corrections[0]!.endpointReads[3]!, c.corrections[0]!.endpointReads[4]!].reduce((x, r) => x + r.width, 0);
    assert.equal(newUses, 4);
    const mVertex = k.vertices.find((v) => hex(v.ref) === M_REF)!;
    assert.deepEqual([mVertex.uses, [0, 1].map((i) => useOf(c.uses[mVertex.first + i], "incoming").rows.length)], [2, [0, 0]]);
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
      const uses = c.entries[drop]!.uses;
      assert.equal(uses.length, 1);
      assert.equal(c.uses[uses[0]!]!.kind, "incoming");
      assert.equal(useOf(c.uses[uses[0]!], "incoming").instruction, 37);
      const r = checkBasisInputs(fresh(item({ ...spec, requests: spec.requests.filter((_, k) => k !== drop) })), graph);
      assert.ok(r.ok, "the prerequisites pass");
      assert.equal(calculateBasis(r.inputs).ok, false);
    }
    void sha;
  });
});
