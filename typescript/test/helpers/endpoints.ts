// Checks shared by the endpoint, pointer and correlate corrections.

import assert from "node:assert/strict";
import { demandAt } from "../../src/internal/demands-api.ts";
import { type Demands } from "../../src/internal/demands.ts";
import { inspectValue, type Value } from "../../src/value.ts";
import { author, clean, qHex, unhex } from "../hand.ts";
import { a, b, c, d, f } from "../rows-fixture.ts";
import type { Holdings } from "../shared-pointers-fixture.ts";
import { stipulated } from "./columns.ts";
import { causesHex, decisionsHex, survivorsHex } from "./standing.ts";

/** The delivered octets of one demand: q, both evidence bodies, their proofs, the response and candidates. */
export function delivered(q: string, resp: string, candidates: readonly Uint8Array[], token = "01") {
  const st = stipulated(q, resp, token);
  return unhex(q).length + st.o.length + author(st.o).length + st.z.length + author(st.z).length + unhex(resp).length +
    candidates.reduce((x, y) => x + y.length, 0);
}
/** The table: Group 0, Hits 0, Group 1, Hits 1 and the decisions row after standing. */
export const STANDING_TABLE: Record<string, { g0: number[]; h0: number[]; g1: number[]; h1: number[]; row: number }> = {
  "a>f": { g0: [2, 3, 4], h0: [3, 4], g1: [1, 2, 3, 4], h1: [2, 3, 4], row: 3 },
  "b>f": { g0: [1], h0: [], g1: [1, 2, 3, 4], h1: [1], row: 0 },
  "c>a": { g0: [5, 6], h0: [6], g1: [6], h1: [6], row: 4 },
  "c>b": { g0: [5, 6], h0: [], g1: [5], h1: [5], row: 2 },
  "d>c": { g0: [], h0: [], g1: [], h1: [], row: 1 },
};
export const at0 = null;
export const qOf = (h: Holdings, index: string, keyT: string, key: string, at: bigint | null = at0) =>
  clean(qHex(h.source, h.rev, h.boundary, at, index, keyT, key, h.cutoffs ?? []));
// §11 suppress over the two paths: decisions c→b, c→a, b→f, d→c, a→f; causes b, d, a, f {b,a}, c {d}.
export const OUT_W = {
  survivors: survivorsHex([]),
  causes: causesHex([[b, [], []], [d, [], []], [a, [], []], [f, [b, a], []], [c, [d], []]]),
  decisions: decisionsHex([[c, b, "suppress", false], [c, a, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true], [a, f, "suppress", true]]),
};
// §13 quotes and §16 W0: a → f ignored (0), c → b ineffective (1), b → f (2), d → c (3); causes b, d, f {b}, c {d}.
export const OUT_W0 = {
  survivors: survivorsHex([]),
  causes: causesHex([[b, [], []], [d, [], []], [f, [b], []], [c, [d], []]]),
  decisions: decisionsHex([[a, f, "ignore", false], [c, b, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true]]),
};

export const strictAt = (dm: Demands, p: number) => {
  const x = demandAt(dm, p);
  assert.ok(x.mode === "strict");
  return x;
};
/** §11 under dispute: all five act. */
export const OUT_DISPUTE = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true]]),
};
export const positionOf = (p: Value): number => {
  const m = new Map(inspectValue(p).value as readonly (readonly [string, { numerator: bigint }])[]);
  return Number(m.get("position")!.numerator);
};
