// Sole trial module referencing witness and vector paths; mutation runs rewrite WITNESS_ROOT only.

import { readFileSync } from "node:fs";

/** The repository's typescript/ directory. */
export const WITNESS_ROOT = new URL("../../../", import.meta.url);

export {
  checkJsonCarrier, COLLECTION, inspectCarried, inspectJsonDelivery, MAX_JSON, MAX_REPLY, prepareJsonRecord, readRecordReply,
  type CarrierResult, type Delivery, type DeliveryResult,
} from "../../../src/at.ts";
export { encodeFile, exportClaim, inspectMember, readFile, receiveClaim } from "../../../src/file.ts";
export { sha256, verifyProof } from "../../../src/assertion.ts";
export { ExecutionLimit } from "../../../src/limits.ts";

/** Octets of a shared vector file, by its path under vectors/alg2/. */
export function vector(path: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`../vectors/alg2/${path}`, WITNESS_ROOT)));
}
