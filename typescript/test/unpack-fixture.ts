// Hand fixtures for slice 3.58 (docs/alg2/3-58-bytes.md), evidence 2: Unpack of vectors/alg2/replay.md
// §41. Unpack keeps Choose (./choose-fixture.ts) through instruction 46, appends instruction 47,
// unpacked, and the output evidence; both are assembled here by the hand encoders from the notation
// that §41 prints, and the whole compared with unpack.cbor. The stores, holdings and callbacks are
// Choose's at snapshot 05 (two tools §§1–3); the proofs are rebuilt by the hand signer of
// ./connect-fixture.ts over the bodies of two tools §1. No witness code builds an expected value.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - A detached proof (03 §1) is 86 | 74 "rhizomatic.signature" | 02 | 69 "preview.1" | 58 20 K |
//   58 20 r | 58 40 sig: 1 + 21 + 1 + 10 + 34 + 34 + 66 = 167 octets. The three byte string heads
//   58 sit at positions 33, 67 and 101 (value 88); the signer occupies 35–66, the Ref 69–100 and the
//   signature 103–166. Positions 0–34 are equal in every proof of this profile, so two proofs first
//   differ at 35 here because K begins d7 (215) and L begins fc (252).
// - marks (41) at 05 holds two proof rows: E's proof of e by K and S's proof of s by L. unpacked
//   projects each to {media, octets, ref, signer}: media application/cbor, octets the 167 Numbers,
//   ref and signer the row's own. The Set orders by media (equal), then octets as a sequence of
//   Numbers (first difference at 35: 215 < 252), so e's row precedes s's, the order of the Refs in
//   marks (e c9… < s f3…). Each evidence row has exactly one contributor, its marks row.
// - evidence is Set({media Text, octets List(Number), ref Ref, signer Key}). As a standalone value:
//   29 octets through the profile, 39 for the type and 1 for the Set payload head. Each row adds
//   88 before counting its Numbers (record 1, media 17, List head 2, Ref and Key 34 each).
//   Numbers 0–23 take 3 octets (82 nn 01), others 4 (82 18 nn 01). The proofs of e and s contain
//   16 and 20 short values. Hence 29 + 39 + 1 + 2 × 88 + 334 × 4 − 36 = 1,545 octets.
// - Work (evidence 4): unpacked runs per marks row record, then for media field, field, field, row
//   (4), octets the same (4), ref field, field, row (3), signer (3): 1 + 4 + 4 + 3 + 3 = 15
//   occurrences per proof, 30 in all, over 2 operand rows. The octets List takes 167 + 3 = 170
//   constructed nodes; the record {media, octets, ref, signer}: type nodes record 1 + Text 1 +
//   List 1 + Number 1 + Ref 1 + Key 1 = 6, payload record 1 + media 1 + List (1 + 167) + ref 1 +
//   signer 1 = 172; 178. The Set of two rows: 7 type nodes + 1 + 2 × 172 = 352.

import { readFileSync } from "node:fs";
import { ar, bs, CBOR, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, X } from "./policy-fixture.ts";
import { arrayItems, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { standalone } from "./policy-fixture.ts";
import { BODIES, bindOf, proofBy, REFS, KEYS } from "./connect-fixture.ts";
import { tableOf } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { CHOOSE, chooseArgs, labOf, type Snapshot } from "./choose-fixture.ts";
import type { Pref } from "./prefer-fixture.ts";
export { CBOR } from "./hand.ts";

export const UNPACK_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/unpack.cbor", import.meta.url)));
export const UNPACK_FILE = hex(UNPACK_BYTES);
export const UNPACK_PIN = [7259, "5b670fd8b252ed18f4ec50dd4e95b07a8777c018d2ac5c7ed214dab7b0ed7ef2"] as const;

// ---------------------------------------------------------------------------------------------
// Unpack: Choose through 46, then unpacked (47) and the output evidence.

export const EVIDENCE_ROW = ar("0e", ar(ar(tx("media"), "02"), ar(tx("octets"), ar("0c", "01")), ar(tx("ref"), "06"), ar(tx("signer"), "07")));
export const EVIDENCE_T = ar("0d", EVIDENCE_ROW);
const f = (e: string, n: string) => X.field(e, n);
const proofField = (n: string) => f(f(f(X.row, "value"), "proof"), n);
export const UNPACKED_E = (o: { media?: string; octets?: string; ref?: string; signer?: string } = {}) => X.record(
  ["media", o.media ?? proofField("media")], ["octets", o.octets ?? proofField("octets")],
  ["ref", o.ref ?? f(f(X.row, "value"), "ref")], ["signer", o.signer ?? f(f(X.row, "value"), "signer")],
);
export const UNPACKED = (e: string = UNPACKED_E()) => decl.ins("unpacked", I_.project(opd("marks", "rows"), e));
export const EVIDENCE_OUT = decl.out("evidence", EVIDENCE_T, opd("unpacked", "rows"));
export function unpack(o: { unpacked?: string; evidence?: string } = {}): string {
  const items = arrayItems(CHOOSE);
  const instructions = arrayItems(items[6]!);
  const outputs = arrayItems(items[7]!);
  return clean(ar(items[0]!, items[1]!, items[2]!, items[3]!, items[4]!, items[5]!,
    ar(...instructions, o.unpacked ?? UNPACKED()), ar(...outputs, o.evidence ?? EVIDENCE_OUT)));
}
export const UNPACK = unpack();

// ---------------------------------------------------------------------------------------------
// The two proofs and the evidence by hand

export const PROOF_E = proofBy("K", BODIES.e!);
export const PROOF_S = proofBy("L", BODIES.s!);
export const PUBLISHED = {
  e: [167, "4942fbbbaa89d081e7ad3a39edded49f647710d5262aae8fbbbdf53398e54124"],
  s: [167, "477e08c37ae1c4b5d6af0e608545f1115b8b92dcee4cb7a85e963b1a5313ebca"],
  evidence: [1545, "f203455b398a3cf57d3b2836f7ece8fae0575a1aeab019295985bc6ade18bbd1"],
  answer: [1641, "6eb0b9704bea225cb84e34e2c39b376ae1c76d615d313ec9078c7d51080217a2"],
  candidates: [2521, "bf8a23e07c32699d0b3ac327852b1b0b3a334ef74267317a69d501f3d12c5fb7"],
} as const;
/** An exact Number n/1 payload. */
export const numP = (n: number) => ar(n < 24 ? n.toString(16).padStart(2, "0") : "18" + n.toString(16).padStart(2, "0"), "01");
export const octetsP = (proof: string) => ar(...[...unhex(proof)].map(numP));
export interface EvidenceRow { readonly proof: string; readonly ref: string; readonly signer: string }
export const EVIDENCE: readonly EvidenceRow[] = [
  { proof: PROOF_E, ref: REFS.e!, signer: KEYS.K! },
  { proof: PROOF_S, ref: REFS.s!, signer: KEYS.L! },
];
export const evidenceRowP = (r: EvidenceRow, proof = r.proof) => ar(tx(CBOR), octetsP(proof), bs(r.ref), bs(r.signer));
export const evidenceHex = (rows: readonly EvidenceRow[] = EVIDENCE) => standalone(EVIDENCE_T, ar(...rows.map((r) => evidenceRowP(r))));

// ---------------------------------------------------------------------------------------------
// Runs

export const unpackInputs = (s: Snapshot = "05", pref: Pref = "K", withhold: ReadonlySet<string> = new Set(), program = UNPACK):
  RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(program, []), args: () => chooseArgs(pref), answers: ["choice", "evidence"], candidates: ["board", "eligible"],
    table: (log) => tableOf(lab, log as Call[]), assignments: bindOf(),
  };
};
export { sha };
