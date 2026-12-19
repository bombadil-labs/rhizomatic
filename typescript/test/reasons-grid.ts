// Slice 3.55 (docs/alg2/3-55-rule-items.md), evidence 1: one program's 64 runs of vectors/alg2/replay.md
// §35, in §23's order. Each run is retained, transported and verified offline with the original
// routes closed, calculated from its own Basis, and every root of every pair is opened on the run
// and on the calculation. The positions come from the actual links alone and must equal the hand
// model of ./reasons-fixture.ts, which reproduces §35's digests on its own before the witness runs.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { calculationCorrelate, calculationSourceRow } from "../src/calculation.ts";
import { calculated, concatenation } from "./calculation-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { arrayItems } from "./retain-fixture.ts";
import { accordRun, ar, bs, claimOfItems, handEvaluation, handInvocation, itemsOf, sha, tx, verifyAccord, type Items6 } from "./accord-fixture.ts";
import { EDITED, GRID, POSITIONS, positionsModel, REASONS, reasonsModel } from "./reasons-fixture.ts";
import { calculationRuleSide, checkSide, runRuleSide } from "./reasons-sides.ts";

/** §23's columns that §35 keeps byte for byte, and §35's columns of each program. */
export const SAME = {
  answer: [2, 4330, "eacb45c89f2299ea84da3174662d5afe4574de820d96cfbb4b7e8efe17691256"],
  candidates: [6, 59098, "7d70dec2d18d9b2a4b1f429830983308bdb18187462d4987195956d02b7d9581"],
} as const;
export const COLUMNS = {
  original: {
    invocation: [64, 55168, "707e51e2e689027b10ac5ac1a92d59ef45bd49409798b3f110346f114ae6d02c"],
    evaluation: [64, 924672, "7cadf03be55e2666d0974b2e63e59dd042da06f1945f3cf4a24ef2a91093bdc4"],
    basis: [64, 622490, "2c08d32370337beeeeae8c85c996632b5aa7d409fe434f04275ebdc532f003f5"],
    replay: [64, 6272, "98c37c9b4d799882ee2f36eec8dd0c32b663d26f272f51065d26b7295842e439"],
  },
  edited: {
    invocation: [64, 55168, "0a6a627b5151ac4785eb21ff96ea40889babe72bf2b4a189ed778752a9330948"],
    evaluation: [64, 924672, "101e5a906bd50a23024f0410647ccb46f61828354be76ffe22e20087362b7cc5"],
    basis: [64, 622490, "2886bfadf3d715c4e7ab219290d18c4da2844f42d3a273e3db0f31d9cafe6263"],
    replay: [64, 6272, "a1c9a51209ad8259f269df761b1c576ee5a1f468ed62559615794050d7e189dc"],
  },
} as const;

/** Run, verify, calculate and inspect all 64 runs of one program; check every column. */
export function checkGrid(order: "original" | "edited"): void {
  const program = order === "original" ? REASONS : EDITED;
  const graph = graphOf(program, []);
  const all: Items6[] = [];
  const positions: number[][] = [];
  const counts = { C: 0, M: 0, P: 0, X: 0, hits: 0, copies: 0 };
  for (const [n, base] of GRID.entries()) {
    const o = { ...base, program, order };
    const m = reasonsModel(o);
    const p = accordRun(o);
    assert.ok(p.r.outcome.ok, `run ${n}`);
    const x = itemsOf(p);
    all.push(x);
    assert.equal(x.invocation, handInvocation(o), `run ${n} invocation`);
    assert.equal(x.evaluation, handEvaluation(x.invocation), `run ${n} evaluation`);
    assert.equal(x.replay, ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(x.evaluation)), bs(sha(x.basis))));
    const ev = arrayItems(x.evaluation);
    assert.deepEqual([arrayItems(ev[6]!).length, arrayItems(ev[7]!).length], [28, 56], `run ${n}`);
    assert.equal(verifyAccord(claimOfItems(x), o).r.ok, true, `run ${n} verifies`);
    const calc = calculated(x.basis, graph);
    const run = checkSide(runRuleSide(p.r.outcome.run), m);
    assert.deepEqual(checkSide(calculationRuleSide(calc), m), run, `run ${n}: both paths`);
    assert.deepEqual(run, positionsModel(o), `run ${n}: the hand model`);
    positions.push(run);
    for (const [e, pair] of m.entries()) {
      counts.C += pair.C.length;
      counts.M += pair.M.length;
      counts.P += pair.P.length;
      counts.X += pair.X.length;
      const c = calculationCorrelate(calc, 0, e, 0, 0)!;
      counts.hits += c.combinations.length;
      for (const [i] of c.combinations) counts.copies += calculationSourceRow(calc, 0, c.read, i).contributors.length;
    }
  }
  assert.deepEqual(counts, { C: 960, M: 448, P: 640, X: 384, hits: 160, copies: 280 });
  for (const k of ["answer", "candidates"] as const) {
    const list = all.map((x) => x[k]);
    assert.equal(new Set(list).size, SAME[k][0], k);
    assert.deepEqual(concatenation(list), [SAME[k][1], SAME[k][2]], k);
  }
  for (const k of ["invocation", "evaluation", "basis", "replay"] as const) {
    const list = all.map((x) => x[k]);
    const [distinct, octets, digest] = COLUMNS[order][k];
    assert.equal(new Set(list).size, distinct, k);
    assert.deepEqual(concatenation(list), [octets, digest], k);
  }
  const flat = Buffer.from(positions.flat());
  assert.equal(new Set(positions.map((x) => x.join())).size, 56);
  assert.equal(flat.length, 17600);
  assert.equal(createHash("sha256").update(flat).digest("hex"), POSITIONS.grid[order]);
}
