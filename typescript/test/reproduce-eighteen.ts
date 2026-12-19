// The §18 case of vectors/alg2/replay.md as test inputs for slice 4.20
// (docs/alg2/4-20-verify-replay.md): z as §2 at trust (54,07), aa at trust (54,08) with revision 01
// or 02 answering E, K's receipt for aa's q with E's digest and J's observation of it under token 0a,
// both deterministic author proofs. Every item is built by the hand signer and encoders; the tests
// accept them only at their published digests.

import { a as A_REF, A as A_BODY, ar, author, rec, COVERAGE, hex, J, K, OBSERVATION, observation, qHex, receipt, REF_KEY_T, refKey, sha, unhex, wrap } from "./hand.ts";
import { readBasis } from "./reproduce-cases.ts";
import { basisHex, entry, E_DIGEST, E_PAIR, O_T, pair, Q_ARG, R_ROWS_T, S_SPEC, standalone } from "./basis-fixture.ts";
import { column, decl, I_, opd, pinOf, program, store, X as expr, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { C_BODY, evaluationHex, G, H_PAIR, O_BODY, O_REF, TWO_SPEC, X, Y, type Authority } from "./replay-fixture.ts";
import { H, rColumn, rInputs } from "./retain-cases.ts";
import { claimOf, type Claim } from "./question-fixture.ts";
import { clean, pin } from "./listed-fixture.ts";
import { collection, heldOf, verifyClaim, type Held } from "./reproduce-fixture.ts";

export type Rev = "01" | "02";
export const E = standalone(E_PAIR);
export const qAa = (rev: Rev) => clean(qHex("53", rev, "50", null, "body", REF_KEY_T, refKey(A_REF)));
export const receiptAa = (rev: Rev) => wrap(K, COVERAGE, receipt(qAa(rev), "02", E_DIGEST));
export const observationAa = (rev: Rev) => wrap(J, OBSERVATION, observation(qAa(rev), K, "0a", [sha(receiptAa(rev))]));
export const proofsAa = (rev: Rev) => [hex(author(receiptAa(rev))), hex(author(observationAa(rev)))];

/** aa: trust (54,08), K's receipt for q with E's digest, J's observation of it; the answer E with no row body. */
export const aaColumn = (rev: Rev) => (log: unknown[]) => {
  const s = store();
  const q = qAa(rev);
  const o = observationAa(rev);
  const c = receiptAa(rev);
  s.pins.set(q, () => [pinOf(K, J, sha(o))]);
  s.held.set(sha(o), () => ({ bodies: [o], proofs: [author(o)] }));
  s.held.set(sha(c), () => ({ bodies: [c], proofs: [author(c)] }));
  s.answers.set(q, () => ({ response: unhex(E), candidates: [] }));
  return [{ ...declared(column("aa", { source: "53", revision: rev, boundary: "50" }, s, log as Call[])), trust: { authority: unhex("54"), choice: unhex("08") } }];
};
export type Order = "z,aa" | "aa,z";
export const eighteen = (rev: Rev, order: Order = "z,aa", o: { readonly a?: boolean } = {}) => rInputs((log) => [
  ...rColumn("z", { cProofs: [X], a: o.a })(log),
  ...aaColumn(rev)(log),
], [["s", order === "z,aa" ? [0, 1] : [1, 0]]]);
export const eighteenRoot = (order: Order = "z,aa") => {
  const comp = (name: string) => [name, "53", "50", [], ["54", name === "z" ? "07" : "08"]] as const;
  const spec: RootSpec = {
    pin: sha(R_PROGRAM), publications: [], args: [Q_ARG], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
    slots: [order === "z,aa" ? [comp("z"), comp("aa")] : [comp("aa"), comp("z")]], restrictions: [],
  };
  return rootHex(spec);
};
const evaluationFor = (rev: Rev, root: string, listed: readonly string[] = ["aa", "z"]) => {
  const request = (name: string, authority: Authority) => ({ name, index: "body", key: TWO_SPEC.requests[0]!.key, strict: "f5", authorities: [authority] });
  return evaluationHex({
    invocation: sha(root), revisions: [["aa", rev], ["z", "01"]], context: TWO_SPEC.context,
    requests: [request("aa", [K, J, sha(observationAa(rev))]), request("z", G)].filter(r => listed.includes(r.name)),
    authentications: listed.flatMap(name => name === "aa" ? proofsAa(rev) : [Y, X]).map(clean).sort(),
  });
};
export const eighteenEvaluation = (rev: Rev, order: Order = "z,aa") => evaluationFor(rev, eighteenRoot(order));
/** Each column's own roster: K observed by J under its observation. */
export const rosters = (rev: Rev) => (column: number) => (column === 0 ? [pin(K, J, O_REF)] : [pin(K, J, sha(observationAa(rev)))]);
export const bodiesOf = (rev: Rev) => collection([O_BODY, C_BODY, observationAa(rev), receiptAa(rev)], (b) => sha(hex(b)));
/** Evaluation positions: aa 0, z 1. */
export const heldAt = (aa: Held, z: Held) => (p: number) => (p === 0 ? aa : z);
export const E_HELD = heldOf(E);
export const H_A = heldOf(H, [A_BODY]);


/** The §18 claim at a revision: the same hand-built Basis at both revisions. */
export const eighteenClaim = (rev: Rev, order: Order = "z,aa"): Claim => {
  const basis = readBasis(order, true, "miss");
  return claimOf(eighteenEvaluation(rev, order), basis, eighteenRoot(order));
};
/** Verify a §18 claim with E at aa and H with A at z. */
export const eighteenRun = (claim: Claim, rev: Rev) =>
  verifyClaim(claim, eighteen(rev), { rosters: rosters(rev), bodies: bodiesOf(rev), held: heldAt(E_HELD, H_A) });

// Split §18 into two instructions. Each read passes on its own. Only the running comparison
// can see that z supplied the body behind a Header missing at aa (04 §4). Project each result
// separately: the hit yields {()}, the miss yields the empty Set. The Basis omits revisions.
// With just output a designated, b stays idle. Its signed entry can still be listed as an extra.
export function separateReads(rev: Rev, missFirst: boolean, mode: "both" | "first" | "first with extra" = "both") {
  const names = missFirst ? ["aa", "z"] : ["z", "aa"];
  const both = mode === "both";
  const demanded = both ? ["aa", "z"] : [names[0]!];
  const listed = mode === "first with extra" ? ["aa", "z"] : demanded;
  const code = program({
    params: [decl.param("r", "relation", R_ROWS_T)],
    slots: [decl.slot("s"), decl.slot("t")],
    instructions: [
      decl.ins("x", I_.read("s", "body", opd("r"))), decl.ins("y", I_.read("t", "body", opd("r"))),
      decl.ins("u", I_.project(opd("x", "rows"), expr.record())), decl.ins("v", I_.project(opd("y", "rows"), expr.record())),
    ],
    outputs: [decl.out("a", O_T, opd("u", "rows")), decl.out("b", O_T, opd("v", "rows"))],
  });
  const root = rootHex({
    pin: sha(code), publications: [], args: [Q_ARG], outputs: both ? [0, 1] : [0], candidates: [], level: "replay", at: null, batch: false,
    slots: names.map(name => [[name, "53", "50", [], ["54", name === "z" ? "07" : "08"]]]), restrictions: [],
  });
  const basis = basisHex({
    ...S_SPEC, pin: sha(code), slots: names.map(name => [[name, "53", "50", []]]),
    requests: demanded.map(name => entry({ name, issuers: [[K, true]], response: name === "z" ? H_PAIR : E_PAIR })),
    outputs: both
      ? pair(rec(["a", O_T], ["b", O_T]), ar(...names.map(name => name === "z" ? ar("80") : "80")))
      : pair(rec(["a", O_T]), ar(missFirst ? "80" : ar("80"))),
  });
  const inputs = {
    ...eighteen(rev), selection: () => selectionOf(code, []), answers: both ? ["a", "b"] : ["a"],
    assignments: [["s", [missFirst ? 1 : 0]], ["t", [missFirst ? 0 : 1]]] as const,
  };
  const held = (p: number) => listed[p] === "aa" ? E_HELD : H_A;
  return verifyClaim(claimOf(evaluationFor(rev, root, listed), basis, root), inputs,
    { rosters: rosters(rev), bodies: bodiesOf(rev), held });
}
