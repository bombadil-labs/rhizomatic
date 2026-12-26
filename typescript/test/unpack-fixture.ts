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

export const unpackInputs = (s: Snapshot = "05", pref: Pref = "K", withhold: ReadonlySet<string> = new Set(), program = UNPACK):
  RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(program, []), args: () => chooseArgs(pref), answers: ["choice", "evidence"], candidates: ["board", "eligible"],
    table: (log) => tableOf(lab, log as Call[]), assignments: bindOf(),
  };
};
export { sha };
