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

const sealed = Symbol("compared demands");
export let constructDemands: (entries: readonly DemandEntry[]) => Demands;
export let openDemands: (demands: unknown) => readonly DemandEntry[];

/** The individual results of a passed comparison, by position. */
export class Demands {
  readonly #entries: readonly DemandEntry[];
  private constructor(token: typeof sealed, entries: readonly DemandEntry[]) {
    if (token !== sealed) throw new TypeError("only a comparison produces Demands");
    this.#entries = entries;
    Object.freeze(this);
  }
  static {
    constructDemands = (entries) => new Demands(sealed, entries);
    openDemands = (demands) => {
      if (typeof demands !== "object" || demands === null || !(#entries in demands)) {
        throw new TypeError("expected Demands");
      }
      return (demands as Demands).#entries;
    };
  }
}

export interface Snap {
  readonly mode: "probe" | "strict";
  readonly request: Request;
  readonly entries: readonly Entry[];
  readonly lookup: Lookup;
  readonly supplied: Supplied | null;
}
