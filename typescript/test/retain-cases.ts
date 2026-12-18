// The covered-read cases of vectors/alg2/replay.md §§2, 8 and 9 as test inputs for slice 4.17
// (docs/alg2/4-17-retain-replay.md): R at L's coordinates with C, O and A signed by the hand signer,
// J's established silence, X′ and the two names z and aa. Each expected root and evaluation is built
// by the hand encoders of ./invocation-fixture.ts and ./replay-fixture.ts.

import { A as A_BODY, author, hex, J, K, OBSERVATION, observation, proofOf, sha, unhex, wrap } from "./hand.ts";
import { column, pinOf, store, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { selectionOf, pairValue } from "./root-fixture.ts";
import { Q_ARG, standalone } from "./basis-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import { C_BODY, C_REF, G, H_PAIR, O_BODY, O_REF, Q, TWO_SPEC, X, Y, type EvaluationSpec } from "./replay-fixture.ts";
import { emptyContext, type RetainInputs } from "./retain-fixture.ts";
import { runReplayFor } from "../src/internal/calls.ts";
import { REPLAY_LIMITS, type ReplayLimits } from "../src/internal/replay.ts";
import { BASIS_LIMITS } from "../src/internal/basis.ts";
import { ROOT_LIMITS, type RootLimits } from "../src/internal/root.ts";
import { RetainWork } from "../src/retain.ts";
import { makeValue, type Value } from "../src/value.ts";
import type { Decision } from "../src/program.ts";
import { ar, clean, INCOMING_T, POINTER_T, qHex, response, tg, tx } from "./hand.ts";
import { decl, I_, opd, program, stipulated } from "./policy-fixture.ts";
import { P as P_BYTES } from "./publication-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import assert from "node:assert/strict";

/** §2's 146-octet invocation, transcribed from replay.md §2. */
export const TWO_INVOCATION = `8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e315820eb11bb99e8e663d7656dedd8ce996173d9b239b820cfc9fd2d694afc
5b4a83b1808182820d820e8182637265660681815820e37208280cc02adb1b4a
a5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655810080667265706c6179
f6f4818185614c4153415080824154410780`;
export const H = standalone(H_PAIR);
const L_AT = { source: "53", revision: "01", boundary: "50" } as const;
/** L's trust coordinate (54, 07) of replay §2. */
const withTrust = (c: ReturnType<typeof declared>) => ({ ...c, trust: { authority: unhex("54"), choice: unhex("07") } });

/** One component for R at L's coordinates: K speaks with C under O; J optionally established silent; C with the given proofs. */
export function rColumn(name: string, o: {
  readonly cProofs?: readonly string[];
  readonly j?: boolean;
  readonly silence?: boolean | undefined;
  readonly a?: boolean | undefined;
  /** List K before J in the store's roster; coverage still orders issuers by Key. */
  readonly kFirst?: boolean | undefined;
} = {}) {
  return (log: unknown[]) => {
    const s = store();
    s.pins.set(Q, () => (o.j === true ? (o.kFirst === true ? [pinOf(K, J, O_REF), pinOf(J, K, SILENCE_REF)] : [pinOf(J, K, SILENCE_REF), pinOf(K, J, O_REF)]) : [pinOf(K, J, O_REF)]));
    s.held.set(O_REF, () => ({ bodies: [O_BODY], proofs: [unhex(Y)] }));
    s.held.set(C_REF, () => ({ bodies: [C_BODY], proofs: (o.cProofs ?? [X]).map(unhex) }));
    if (o.j === true) s.held.set(SILENCE_REF, () => (o.silence === false ? null : { bodies: [SILENCE], proofs: [unhex(Z)] }));
    s.answers.set(Q, () => ({ response: unhex(H), candidates: o.a === false ? [] : [A_BODY] }));
    return [withTrust(declared(column(name, L_AT, s, log as Call[])))];
  };
}
export const rInputs = (table: RetainInputs["table"], assignments: RetainInputs["assignments"] = [["s", [0]]]): RetainInputs => ({
  selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], table, assignments,
});

/** X′: X with the published signature. */
export const X2 = proofOf(K, C_REF, "93c9449be4e3975f799a691f11d3bdab8ac6348ba2afbdfb9310fdb6b32ebdd714741be5b3a1b60c5b676a70cb3baffed12727495c5836b631ff027e5dcaf606");

/** K's observation of J's silence: token 09, no members; its Ref and K's proof Z. */
export const SILENCE = wrap(K, OBSERVATION, observation(Q, J, "09", []));
export const SILENCE_REF = sha(SILENCE);
export const Z = hex(author(SILENCE));

export const CHOICES = [[], [X], [X2], [X2, X]] as const;
/** The table [z, aa]; the slot takes them in the given order. */
export const nineInputs = (order: "z,aa" | "aa,z", both: boolean, z: readonly string[], aa: readonly string[], o: { zSilence?: boolean; aaA?: boolean } = {}): RetainInputs =>
  rInputs((log) => [
    ...rColumn("z", { cProofs: z, j: both, silence: o.zSilence })(log),
    ...rColumn("aa", { cProofs: aa, j: both, a: o.aaA })(log),
  ], [["s", order === "z,aa" ? [0, 1] : [1, 0]]]);
/** The root of §9 by hand: §2's root with the slot (z, aa) or (aa, z). */
export const nineRoot = (order: "z,aa" | "aa,z"): string => {
  const comp = (name: string) => [name, "53", "50", [], ["54", "07"]] as const;
  const spec: RootSpec = {
    pin: sha(R_PROGRAM), publications: [], args: [Q_ARG], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
    slots: [order === "z,aa" ? [comp("z"), comp("aa")] : [comp("aa"), comp("z")]], restrictions: [],
  };
  return rootHex(spec);
};
/** The expected evaluation of one §9 success: aa then z, each listing J (if accepted) before K; the union of all proofs. */
export const nineSpec = (order: "z,aa" | "aa,z", both: boolean, z: readonly string[], aa: readonly string[]): EvaluationSpec => {
  const authorities = both ? [HA_SILENCE, G] : [G];
  const request = (name: string) => ({ name, index: "body", key: TWO_SPEC.requests[0]!.key, strict: "f5", authorities });
  const proofs = [...new Set([Y, ...(both ? [Z] : []), ...z, ...aa])].sort();
  return {
    invocation: sha(nineRoot(order)), revisions: [["aa", "01"], ["z", "01"]], context: TWO_SPEC.context,
    requests: [request("aa"), request("z")], authentications: proofs,
  };
};
export const HA_SILENCE = [J, K, SILENCE_REF] as const;

// ---------------------------------------------------------------------------------------------
// Driving the entry with private limits, and the fraction case

export const lowered = (over: Partial<ReplayLimits>): ReplayLimits => ({ ...REPLAY_LIMITS, ...over });

/** The Replay entry through the driver, with private limits. Routes and decisions close afterwards. */
export function drive(o: RetainInputs, limits: ReplayLimits = REPLAY_LIMITS, meter = new RetainWork(), rootLimits: RootLimits = ROOT_LIMITS, context?: unknown) {
  const log: unknown[] = [];
  return {
    r: runReplayFor(o.selection(), o.args(), o.answers, o.candidates ?? [], "replay", o.batch ?? false, o.clock ?? null, o.table(log),
      o.assignments ?? [], o.restrictions ?? [], (d: Decision) => (o.decide === undefined ? true : o.decide(d)),
      context === undefined ? (o.context?.() ?? emptyContext()) : context, meter, limits, BASIS_LIMITS, rootLimits),
    meter, log,
  };
}
export const two = () => rInputs(rColumn("L"));
export const p1 = (): RetainInputs => ({ selection: () => selectionOf(hex(P_BYTES), []), args: () => [["r", pairValue(R_ARG)]], answers: ["keep"], table: () => [] });
export const four = () => nineInputs("z,aa", true, [X], [X2]);

/** An incoming read keyed by {target: Target}: the argument holds Number 2 as its Target. */
export const TARGET_T = ar("0d", INCOMING_T.t);
export const NUM = program({
  params: [decl.param("r", "relation", TARGET_T)],
  slots: [decl.slot("s")],
  instructions: [decl.ins("x", I_.read("s", "incoming", opd("r")))],
  outputs: [decl.out("o", ar("0d", ar("0e", ar(ar(tx("key"), INCOMING_T.t), ar(tx("value"), POINTER_T)))), opd("x", "rows"))],
});
export const NUM_KEY = ar(tg.num(2, 1));
export const NUM_Q = clean(qHex("53", "01", "50", null, "incoming", INCOMING_T.t, NUM_KEY));
export const NUM_EMPTY = clean(response(INCOMING_T.t, POINTER_T, []));
export const numInputs = (context: () => Value): RetainInputs => ({
  selection: () => selectionOf(NUM, []), args: () => [["r", pairValue(ar(TARGET_T, ar(NUM_KEY)))]], answers: ["o"],
  table: (log) => {
    const s = store();
    const ev = stipulated(NUM_Q, NUM_EMPTY);
    s.pins.set(NUM_Q, () => [pinOf(K, J, ev.pin)]);
    s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
    s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
    s.answers.set(NUM_Q, () => ({ response: unhex(NUM_EMPTY), candidates: [] }));
    return [declared(column("s", { source: "53", revision: "01", boundary: "50" }, s, log as Call[]))];
  },
  assignments: [["s", [0]]], context,
});
/** A record with one Number field n/d. */
export const numberRecord = (n: bigint, d: bigint) => {
  const v = makeValue({ kind: "record", fields: [["n", { kind: "number" }]] }, [["n", { kind: "number", numerator: n, denominator: d }]]);
  assert.ok(v.ok);
  return v.value;
};
