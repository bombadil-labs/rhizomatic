// The handoff snapshots: expected answers, graphs and traces.

import assert from "node:assert/strict";
import {
  calculationEndpointUse, calculationIncomingUse, calculationUse, calculationUseKind, calculationUses, type BasisCalculation,
} from "../../src/calculation.ts";
import type { Observation } from "../../src/observation.ts";
import type { ObservedResult, ProgramGraph } from "../../src/program.ts";
import { POLICY, x } from "../calls-fixture.ts";
import { ar, file, hex, m, ma, mb, n, tx } from "../hand.ts";
import type { Snapshot } from "../handoff-fixture.ts";
import { qValue } from "../policy-fixture.ts";
import { graphOf, lazyValue } from "../restrictions-helpers.ts";
import { causesHex, decisionsHex, survivorsHex } from "../shared-fixture.ts";
import { X_PAYLOAD } from "../threshold-fixture.ts";
import { value } from "./values.ts";

// Discovery §10's nine results, by hand: survivors {ref}, causes [target, suppressors, disputes], decisions [source, target, disposition, effective].
export const NINE: Record<Snapshot, { survivors: string; causes: string; decisions: string }> = {
  start: { survivors: survivorsHex([mb, ma]), causes: causesHex([[mb, [], []], [ma, [], []]]), decisions: decisionsHex([]) },
  withdraw: { survivors: survivorsHex([ma]), causes: causesHex([[ma, [], []], [n, [], []], [mb, [n], []]]), decisions: decisionsHex([[n, mb, "suppress", true]]) },
  restore: {
    survivors: survivorsHex([mb, ma]),
    causes: causesHex([[m, [], []], [mb, [], []], [ma, [], []], [n, [m], []]]),
    decisions: decisionsHex([[n, mb, "suppress", false], [m, n, "suppress", true]]),
  },
};
export type Name = "One" | "Two";
export const ONE = hex(file("one.cbor"));
export const TWO = hex(file("two.cbor"));
export const GRAPHS: Record<Name, () => ProgramGraph> = {
  One: lazyValue(() => graphOf(ONE, [POLICY])),
  Two: lazyValue(() => graphOf(TWO, [POLICY])),
};

/** Every use's kind and table position, in global use order. */
export function trace(c: BasisCalculation): [string, number][] {
  return Array.from({ length: calculationUses(c) }, (_, u) => {
    const kind = calculationUseKind(c, u);
    const entry = kind === "read" ? calculationUse(c, u).entry : kind === "incoming" ? calculationIncomingUse(c, u).entry : calculationEndpointUse(c, u).entry;
    return [kind, entry];
  });
}
export const ELEVEN: Record<"One" | "Two", Record<Snapshot, readonly [number, string]>> = {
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
// Trace: One with four more outputs (§13 "Select an explanation"), as in ./handoff.test.ts.
export const TRACE_T = {
  survivors: ar("0d", ar("0e", ar(ar(tx("ref"), "06")))),
  causes: ar("0d", ar("0e", ar(ar(tx("disputes"), ar("0d", "06")), ar(tx("suppressors"), ar("0d", "06")), ar(tx("target"), "06")))),
  decisions: ar("0d", ar("0e", ar(ar(tx("disposition"), "02"), ar(tx("effective"), "00"), ar(tx("source"), "06"), ar(tx("target"), "06")))),
};
export const TRACE = (() => {
  const h = ONE;
  const outputs = h.slice(h.lastIndexOf("82" + "83" + tx("verdicts")));
  const extra = [
    ar(tx("signed"), ar("0d", ar("0e", ar(ar(tx("ref"), "06")))), ar(tx("d"), tx("rows"))),
    ar(tx("survivors"), TRACE_T.survivors, ar(tx("standing"), tx("survivors"))),
    ar(tx("causes"), TRACE_T.causes, ar(tx("standing"), tx("causes"))),
    ar(tx("decisions"), TRACE_T.decisions, ar(tx("standing"), tx("decisions"))),
  ];
  return h.slice(0, h.length - outputs.length) + "86" + outputs.slice(2) + extra.join("");
})();
export const observed = (r: ObservedResult): Observation => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r.observation;
};

/** Routes and decisions that throw once armed. */
export function arming() {
  let armed = false;
  return { guard: () => { if (armed) throw new Error("an armed route or decision was called"); }, arm: () => { armed = true; } };
}
// §13's table, read with §12's values: count at 27, pass at 28 and support by program.
export const EXPECTED: Record<Snapshot, Record<Name, { support: string[]; verdict: boolean }>> = {
  start: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
  withdraw: { One: { support: [ma], verdict: true }, Two: { support: [], verdict: false } },
  restore: { One: { support: [mb, ma], verdict: true }, Two: { support: [mb, ma], verdict: true } },
};
export const KX = () => value(qValue([x]));
// Handoff §2's witnesses by run and snapshot, and §3's items by hand from §12's values.
export const WITNESSES: Record<Name, Record<Snapshot, string[]>> = {
  One: { start: [mb, ma], withdraw: [ma], restore: [mb, ma] },
  Two: { start: [mb, ma], withdraw: [], restore: [mb, ma] },
};
export const xq = { key: "x", hex: X_PAYLOAD };
