// The committed Withdraw file. This module reads withdrawal.cbor when it loads; the export tests' guarded children must not import it.

import assert from "node:assert/strict";
import { clean, sha, withdrawalEvidence } from "../hand.ts";
import { offer, stipulated, type Store } from "./columns.ts";

export const FILE = withdrawalEvidence();

/** Question i of coverage §6 at Withdraw, with the file's bodies and proofs and stipulated pins. */
export function offerFile(s: Store, q: string, resp: string | null, candidates: Uint8Array[], answer: string) {
  const st = stipulated(q, answer);
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  assert.ok(fo !== undefined && fz !== undefined, "the file holds the question's evidence");
  offer(s, q, { o: fo, z: fz, pin: st.pin }, resp, candidates, { o: [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
}
