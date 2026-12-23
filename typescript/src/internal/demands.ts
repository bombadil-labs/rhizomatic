// Shared input state across positions of one demand comparison.
import type { Request } from "./request.ts";
import type { Entry, Lookup } from "./coverage.ts";
import type { Supplied } from "./response.ts";
import type { Coverage } from "./decisions/coverage.ts";
import type { IndividualResponse } from "./decisions/response.ts";

/** The individual results at one position. Handles are immutable and need no recheck. */
export type DemandEntry =
  | { readonly mode: "probe"; readonly request: Request; readonly coverage: Coverage }
  | { readonly mode: "strict"; readonly request: Request; readonly coverage: Coverage; readonly response: IndividualResponse };

/** The individual results of a passed comparison, by position. */
export interface Demands {
  readonly entries: readonly DemandEntry[];
}

export interface Snap {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  readonly entries: readonly Entry[];
  readonly lookup: Lookup;
  readonly supplied: Supplied | null;
}
