// Checks shared by the endpoint, pointer and correlate corrections.

import assert from "node:assert/strict";
import { inspectCorrection, type Correction } from "../../src/correct.ts";
import { demandAt, DemandsWork, type Demands } from "../../src/demands.ts";
import { runEndpoints } from "../../src/internal/decisions.ts";
import { standingDecision } from "../../src/standing.ts";
import { checkRule, inspectValue, type BoundRule, type CheckedRule, type ParameterDeclaration, type Value } from "../../src/value.ts";
import { author, clean, hex, qHex, unhex } from "../hand.ts";
import { a, b, c, d, f, nameOf } from "../rows-fixture.ts";
import type { Holdings, Lab } from "../shared-pointers-fixture.ts";
import { stipulated, type Call } from "./columns.ts";
import { causesHex, decisionsHex, dOf, notesCollide, ROLES2, survivorsHex } from "./standing.ts";

export function plan(rule: unknown, params: readonly ParameterDeclaration[] = []): CheckedRule {
  const r = checkRule(rule, params);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}

/** The delivered octets of one demand: q, both evidence bodies, their proofs, the response and candidates. */
export function delivered(q: string, resp: string, candidates: readonly Uint8Array[], token = "01") {
  const st = stipulated(q, resp, token);
  return unhex(q).length + st.o.length + author(st.o).length + st.z.length + author(st.z).length + unhex(resp).length +
    candidates.reduce((x, y) => x + y.length, 0);
}
export const local = (name: string) => ["local", name];
export const caseOf = (o: unknown, absent: unknown, name: string, present: unknown) => ["case", o, absent, name, present];
export const pinsAsked = (log: Call[]) => log.filter((x) => x.kind === "pins").map((x) => x.arg);
export const noRetry = (log: Call[]) => {
  const p = pinsAsked(log);
  assert.equal(new Set(p).size, p.length, "no q is asked twice");
};
export const pairName = (run: Correction, k: number) => {
  const dd = standingDecision(inspectCorrection(run).standing, k);
  return `${nameOf(hex(dd.source))}>${nameOf(hex(dd.target))}`;
};
/** The table: Group 0, Hits 0, Group 1, Hits 1 and the decisions row after standing. */
export const TABLE: Record<string, { g0: number[]; h0: number[]; g1: number[]; h1: number[]; row: number }> = {
  "a>f": { g0: [2, 3, 4], h0: [3, 4], g1: [1, 2, 3, 4], h1: [2, 3, 4], row: 3 },
  "b>f": { g0: [1], h0: [], g1: [1, 2, 3, 4], h1: [1], row: 0 },
  "c>a": { g0: [5, 6], h0: [6], g1: [6], h1: [6], row: 4 },
  "c>b": { g0: [5, 6], h0: [], g1: [5], h1: [5], row: 2 },
  "d>c": { g0: [], h0: [], g1: [], h1: [], row: 1 },
};
export const at0 = null;
export const qOf = (h: Holdings, index: string, keyT: string, key: string, at: bigint | null = at0) =>
  clean(qHex(h.source, h.rev, h.boundary, at, index, keyT, key, h.cutoffs ?? []));
export const eq = (x: unknown, y: unknown) => ["eq", x, y];
export const self = (e: unknown) => eq(e, e);
export const member = (x: unknown, s: unknown) => ["member", x, s];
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

/** A symbolic run: only its outcome. */
export function symbolic(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), label: ((r: Uint8Array) => Uint8Array) | null = notesCollide) {
  const r = runEndpoints(D, ROLES2(), rule, x.at, x.columns, x.S, x.H, x.P, meter, label);
  if (label !== null) assert.deepEqual(Object.keys(r), ["outcome"], "a symbolic run returns only its outcome");
  return r.outcome;
}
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
export const refIn = (h: string) => ({ kind: "ref", address: unhex(h) });
export const askedAny = (log: Call[], ...qs: string[]) => log.some((x) => qs.map(clean).includes(x.arg));
export const positionOf = (p: Value): number => {
  const m = new Map(inspectValue(p).value as readonly (readonly [string, { numerator: bigint }])[]);
  return Number(m.get("position")!.numerator);
};
export const answersAsked = (log: Call[]) => log.filter((x) => x.kind === "answer").map((x) => x.arg);
