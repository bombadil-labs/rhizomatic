// The relay lab: context, terms and the ordered withdrawal questions.

import { ar, bs, clean, HEADER_T, hex, rec, tx, unhex } from "../hand.ts";
import { entriesOf, labOf } from "../handoff-fixture.ts";
import { handoffFile, labFile } from "../replay-fixture.ts";
import { heldOf, type Held } from "../reproduce-fixture.ts";
import { questionParts } from "../retain-fixture.ts";
import { utf8Order } from "./cbor.ts";
import { SH, SS, TH, TS } from "./rules.ts";

/** §11's terms line for Two, exactly, without a newline. */
export const TWO_TERMS = "terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.";
/** Two's context of replay §11 by hand: three Bytes fields in name order. */
export const TWO_CONTEXT = ar(
  ar("0e", ar(ar(tx("roster"), "03"), ar(tx("rosterProof"), "03"), ar(tx("terms"), "03"))),
  ar(
    ar(tx("application/cbor"), bs(hex(labFile("roster-1.cbor")))),
    ar(tx("application/cbor"), bs(hex(labFile("proof-1.cbor")))),
    ar(tx("text/plain"), bs(Buffer.from(TWO_TERMS, "ascii").toString("hex"))),
  ),
);
// One at Withdraw, its holdings by evaluation position.
export const LAB = labOf("withdraw");
export const ORDERED = (() => {
  const seen = new Map<string, { name: string; q: string; number: number }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = LAB.questions.get(k)!;
    seen.set(clean(q), { name: component, q: clean(q), number: k });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key)));
})();
export const PAIR15_T = rec(["source", "06"], [SH, ar("0b", HEADER_T)], [SS, ar("0d", "07")], ["target", "06"], [TH, ar("0b", HEADER_T)], [TS, ar("0d", "07")]);
export const withdrawHeld = (p: number): Held => {
  const x = LAB.questions.get(ORDERED[p]!.number)!;
  return heldOf(clean(x.resp), x.candidates);
};
export const PUBLICATION_PROOF = hex(handoffFile("publication-proof.cbor"));
