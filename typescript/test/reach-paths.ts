// Shared by the slice 3.61 tests (docs/alg2/3-61-reach.md): §46's Positions of one walk, rebuilt from
// its links alone with the values compared at each hop against the hand model of ./reach-fixture.ts.

import assert from "node:assert/strict";
import { encodeValuePair, type OperationRun, type Value } from "../src/value.ts";
import { arrayItems } from "./retain-fixture.ts";
import { clean, edgeRowP, edgesHex, hex, reachedHex, seedRowP, seedsHex, unhex, VERTEX, type ReachModel } from "./reach-fixture.ts";

const enc = (v: Value) => hex(encodeValuePair(v).bytes);
const payloadOf = (pair: string) => arrayItems(pair)[1]!;

/** One walk on execution or in a calculation. */
export interface Path { readonly name: string; readonly closed: OperationRun }

/**
 * Positions of one path from its links alone, comparing values at each hop: both bound inputs row by
 * row; every seed to its result position and back; every edge to its source and destination result
 * positions or to no contribution, its input row kept either way; every result position to its seed
 * and its incoming edges; the single-position queries and the bulk links agreeing throughout.
 */
export function positionsOf(p: Path, m: ReachModel): number[] {
  const u = p.closed;
  assert.equal(u.kind, "walk");
  assert.equal(enc(u.input), clean(seedsHex(m.seeds)), `${p.name}: seeds`);
  assert.equal(enc(u.rightInput!), clean(edgesHex(m.edges)), `${p.name}: edges`);
  assert.equal(enc(u.result), clean(reachedHex(m)), `${p.name}: reached`);
  assert.deepEqual([u.inputSize, u.rightSize, u.resultSize], [m.seeds.length, m.edges.length, m.reached.length]);
  const vertexOf = (v: Value) => arrayItems(payloadOf(enc(v)))[0]!;
  m.seeds.forEach((n, i) => assert.equal(payloadOf(enc(u.inputRow(i))), clean(seedRowP(n)), `${p.name}: seed ${i}`));
  m.edges.forEach((e, k) => assert.equal(payloadOf(enc(u.rightRow(k))), clean(edgeRowP(e)), `${p.name}: edge ${k}`));
  const links = u.links();
  assert.ok(links.kind === "walk");
  // Seeds to results.
  m.seeds.forEach((n, i) => {
    const j = u.walkSeed(i);
    assert.equal(j, m.seedResult[i], `${p.name}: seed ${i} reaches its result`);
    assert.equal(links.seeds[i], j);
    assert.equal(vertexOf(u.resultRow(j)), clean(VERTEX[n]));
    assert.equal(enc(u.resultRow(j)), enc(u.inputRow(i)), `${p.name}: a seed's own row`);
  });
  // Edges to results, or no contribution.
  m.edges.forEach(([s, d], k) => {
    const ends = u.walkEdge(k);
    assert.deepEqual(ends, m.ends[k], `${p.name}: edge ${k}`);
    assert.deepEqual(links.edges[k], ends);
    const row = arrayItems(payloadOf(enc(u.rightRow(k))));
    if (ends === null) {
      assert.ok(!m.reached.includes(s), `${p.name}: an edge without contribution has an unreached source`);
      return;
    }
    assert.equal(vertexOf(u.resultRow(ends[0])), clean(VERTEX[s]));
    assert.equal(vertexOf(u.resultRow(ends[1])), clean(VERTEX[d]));
    assert.deepEqual([row[0], row[1]], [clean(VERTEX[s]), clean(VERTEX[d])]);
  });
  // Results to seeds and incoming edges.
  const out = [u.inputSize, u.rightSize, u.resultSize];
  for (let j = 0; j < u.resultSize; j += 1) {
    const src = u.walkSources(j);
    assert.deepEqual(src, links.sources[j], `${p.name}: bulk and single agree at ${j}`);
    assert.equal(src.seed, m.seed[j], `${p.name}: seed of ${j}`);
    assert.deepEqual(src.edges, m.incoming[j], `${p.name}: incoming of ${j}`);
    if (src.seed !== null) assert.equal(enc(u.inputRow(src.seed)), enc(u.resultRow(j)));
    out.push(src.seed === null ? 0 : src.seed + 1, src.edges.length);
    for (const e of src.edges) {
      const row = arrayItems(payloadOf(enc(u.rightRow(e))));
      assert.equal(row[1], vertexOf(u.resultRow(j)), `${p.name}: edge ${e} ends at ${j}`);
      const ends = u.walkEdge(e);
      assert.ok(ends !== null && ends[1] === j);
      assert.equal(vertexOf(u.resultRow(ends[0])), row[0], `${p.name}: edge ${e}'s source is reached`);
      out.push(e, ends[0]);
    }
  }
  return out;
}


/**
 * Which check decided a failed verification: the rebuilt Evaluation agrees in full, then the one Basis
 * comparison stops at a length difference (no octet examined) or at the first differing octet,
 * derived here from the two items' bytes. Nothing later, the Replay included, is compared.
 */
export function decidedByBasis(meter: { bases: { equalities: number; equalityOctets: number }; comparisons: number; comparedOctets: number },
  evaluation: string, original: string, received: string): void {
  const x = unhex(original);
  const y = unhex(received);
  let first = 0;
  while (first < x.length && x[first] === y[first]) first += 1;
  assert.ok(first < x.length || x.length !== y.length, "the Bases differ");
  const octets = x.length === y.length ? first + 1 : 0;
  assert.deepEqual([meter.bases.equalities, meter.bases.equalityOctets], [1, octets]);
  // Two final comparisons begun, the Evaluation and the Basis, and the octets each examined.
  assert.deepEqual([meter.comparisons, meter.comparedOctets], [2, unhex(evaluation).length + octets]);
}
