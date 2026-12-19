// The §9-based cases of vectors/alg2/replay.md §§17–18 as test inputs for slice 4.20
// (docs/alg2/4-20-verify-replay.md): the root of §9 with any argument and z's trust choice, r's
// empty Set, the flipped key Ref of §17 and the two trust choices of §15. Each root comes from the
// hand encoder of ./invocation-fixture.ts.

import { a as A_REF, ar, bs, K, sha, unhex } from "./hand.ts";
import { basisHex, E_PAIR, entry, JK, O_EMPTY, O_ONE, pair, Q_ARG, R_ROWS_T, S_SPEC } from "./basis-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";

import { rColumn, rInputs } from "./retain-cases.ts";
import { H_PAIR, X } from "./replay-fixture.ts";
import { X2 } from "./retain-cases.ts";
import type { RetainInputs } from "./retain-fixture.ts";

/** r's empty Set of the same type. */
export const EMPTY_ARG = pair(R_ROWS_T, "80");
/** §17's changed Ref: the low bit of the key Ref's last octet flipped, 55 to 54. */
export const A_REF_KEY_FLIP = (() => {
  if (!A_REF.endsWith("55")) throw new Error("A's Ref ends in 55");
  return pair(R_ROWS_T, ar(ar(bs(A_REF.slice(0, -2) + "54"))));
})();
export { Q_ARG };
/** The root of §9 by hand with the given argument, slot order and z's trust choice. */
export const nineRootWith = (order: "z,aa" | "aa,z", arg: string, zChoice = "07"): string => {
  const comp = (name: string) => [name, "53", "50", [], ["54", name === "z" ? zChoice : "07"]] as const;
  const spec: RootSpec = {
    pin: sha(R_PROGRAM), publications: [], args: [arg], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
    slots: [order === "z,aa" ? [comp("z"), comp("aa")] : [comp("aa"), comp("z")]], restrictions: [],
  };
  return rootHex(spec);
};
/** §15's two trust choices: z at (54,08) accepts K alone with X; aa accepts J and K with X′. */
export const twoTrustInputs = (): { readonly inputs: RetainInputs; readonly recipient: RetainInputs; readonly root: string } => {
  const inputs = rInputs((log) => [
    ...rColumn("z", { cProofs: [X], j: false })(log).map((c) => ({ ...c, trust: { authority: unhex("54"), choice: unhex("08") } })),
    ...rColumn("aa", { cProofs: [X2], j: true })(log),
  ], [["s", [0, 1]]]);
  return { inputs, recipient: inputs, root: nineRootWith("z,aa", Q_ARG, "08") };
};

/** R, independent of the producer. The key controls both the request table and the projection.
 * §17 has two hits, §15 changes just z's issuers, and §18 has one hit and one miss. */
export function readBasis(order: "z,aa" | "aa,z", key: boolean, variant: "both" | "two-trust" | "miss" = "both"): string {
  return basisHex({
    ...S_SPEC, args: [[0, key ? Q_ARG : EMPTY_ARG]],
    slots: [order.split(",").map(name => [name, "53", "50", []])],
    requests: key ? ["aa", "z"].map(name => entry({
      name, issuers: variant === "both" || (variant === "two-trust" && name === "aa") ? JK : [[K, true]],
      response: variant === "miss" && name === "aa" ? E_PAIR : H_PAIR,
    })) : [],
    outputs: key ? O_ONE : O_EMPTY,
  });
}
