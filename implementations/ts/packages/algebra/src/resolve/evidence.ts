// Existing resolve -> algebra edge exposes evidence ports to command without an upward import.
export {
  encodeHViewEnvelope,
  decodeHViewEnvelope,
  type HViewEnvelopeLimits,
} from "../algebra/hview-envelope.js";
export { hviewCanonicalHex, type HView, type HVEntry } from "../algebra/hview.js";
import type { HView } from "../algebra/hview.js";
/**
 * `HView` under the name that command imports through resolve (SPEC-19 C-13). The public name
 * stays `HView`, exported through algebra/hview.ts.
 */
export type EvidenceHView = HView;
