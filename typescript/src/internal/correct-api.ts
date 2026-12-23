// Authorized correction standing access: spec/alg2/08-discovery.md §§1 and 3–7.

import type { Standing } from "./standing-handle.ts";
import { type Correction, openCorrection } from "./correct.ts";

export { Correction } from "./correct.ts";

/** The standing step of the run: its three relations and links. */
export function correctionStanding(run: Correction): Standing {
  return openCorrection(run).standing;
}
