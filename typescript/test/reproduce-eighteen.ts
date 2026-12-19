// The §18 case of vectors/alg2/replay.md as test inputs for slice 4.20
// (docs/alg2/4-20-verify-replay.md): z as §2 at trust (54,07), aa at trust (54,08) with revision 01
// or 02 answering E, K's receipt for aa's q with E's digest and J's observation of it under token 0a,
// both deterministic author proofs. Every item is built by the hand signer and encoders; the tests
// accept them only at their published digests.

import { a as A_REF, A as A_BODY, author, COVERAGE, hex, J, K, OBSERVATION, observation, qHex, receipt, REF_KEY_T, refKey, sha, unhex, wrap } from "./hand.ts";
import { basisBytes } from "../src/basis.ts";
import { E_DIGEST, E_PAIR, Q_ARG, standalone } from "./basis-fixture.ts";
import { column, pinOf, store, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { C_BODY, evaluationHex, G, O_BODY, O_REF, TWO_SPEC, X, Y, type Authority } from "./replay-fixture.ts";
import { H, rColumn, rInputs } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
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
export const eighteenEvaluation = (rev: Rev, order: Order = "z,aa") => {
  const request = (name: string, authority: Authority) => ({ name, index: "body", key: TWO_SPEC.requests[0]!.key, strict: "f5", authorities: [authority] });
  return evaluationHex({
    invocation: sha(eighteenRoot(order)), revisions: [["aa", rev], ["z", "01"]], context: TWO_SPEC.context,
    requests: [request("aa", [K, J, sha(observationAa(rev))]), request("z", G)], authentications: [Y, X, ...proofsAa(rev)].map(clean).sort(),
  });
};
/** Each column's own roster: K observed by J under its observation. */
export const rosters = (rev: Rev) => (column: number) => (column === 0 ? [pin(K, J, O_REF)] : [pin(K, J, sha(observationAa(rev)))]);
export const bodiesOf = (rev: Rev) => collection([O_BODY, C_BODY, observationAa(rev), receiptAa(rev)], (b) => sha(hex(b)));
/** Evaluation positions: aa 0, z 1. */
export const heldAt = (aa: Held, z: Held) => (p: number) => (p === 0 ? aa : z);
export const E_HELD = heldOf(E);
export const H_A = heldOf(H, [A_BODY]);


/** The §18 claim at a revision: the hand evaluation with the producer's Basis at 02, the same for both revisions. */
export const eighteenClaim = (rev: Rev, order: Order = "z,aa"): Claim => {
  const basis = hex(basisBytes(retain(eighteen("02", order)).r.basis!));
  return claimOf(eighteenEvaluation(rev, order), basis, eighteenRoot(order));
};
/** Verify a §18 claim with E at aa and H with A at z. */
export const eighteenRun = (claim: Claim, rev: Rev) =>
  verifyClaim(claim, eighteen(rev), { rosters: rosters(rev), bodies: bodiesOf(rev), held: heldAt(E_HELD, H_A) });
void A_BODY; void C_BODY; void O_BODY; void O_REF; void X; void Y; void G; void unhex; void pin; void collection; void H;
