// Sole trial module referencing witness and vector paths; mutation runs rewrite WITNESS_ROOT only.

import { readFileSync } from "node:fs";

/** The repository's typescript/ directory. */
export const WITNESS_ROOT = new URL("../../../", import.meta.url);

export { COLLECTION, inspectCarried, type CarrierResult, type Delivery, type DeliveryResult } from "../../../src/at.ts";
export { checkJsonCarrier, inspectJsonDelivery, MAX_JSON, prepareJsonRecord } from "../../../src/at-json.ts";
export { MAX_REPLY, readRecordReply } from "../../../src/at-reply.ts";
export { encodeFile, exportClaim, inspectMember, readFile, receiveClaim, Work } from "../../../src/file.ts";
export { verifyProof } from "../../../src/proof.ts";
export { ExecutionLimit, sha256 } from "../../../src/assertion.ts";

/** Octets of a shared vector file, by its path under vectors/alg2/. */
export function vector(path: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../vectors/alg2/${path}`, WITNESS_ROOT)));
}
