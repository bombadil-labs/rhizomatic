// The first two acquisition passes of 3.24 (docs/alg2/3-24-acquire.md): ask for the caller's pins
// at every position, then for a strict read each answer, owning every reply before the next call.
// Only ../demands.ts runs the third pass over a Gathered, and only once.

import { isRequest, type Request } from "../request.ts";
import { ValueWork } from "../value.ts";
import { AcquireWork } from "./acquire-work.ts";
import { snapshotRoster, type Lookup } from "./coverage.ts";
import { DemandsWork, type Snap } from "./demands.ts";
import { ResponseWork, snapshotResponse, type Supplied } from "./response.ts";
import type { Totals } from "./totals.ts";

/** The functions of one column, each read once from the slot. A probe has no answer function. */
export interface Route {
  readonly pins: (q: Request) => unknown;
  readonly lookup: Lookup;
  readonly answer: ((q: Request) => unknown) | null;
}

interface State {
  readonly snaps: readonly Snap[];
  readonly meter: DemandsWork;
  readonly totals: Totals;
  used: boolean;
}

const token = Symbol("gathered evidence");
let construct: (state: State) => Gathered;
let open: (gathered: unknown) => State;

/** The owned replies of every position, ready for the joint comparison. Usable once. */
export class Gathered {
  readonly #state: State;
  private constructor(t: typeof token, state: State) {
    if (t !== token) throw new TypeError("only gather produces Gathered");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Gathered(token, state);
    open = (gathered) => {
      if (typeof gathered !== "object" || gathered === null || !(#state in gathered)) throw new TypeError("expected Gathered");
      return (gathered as Gathered).#state;
    };
  }
}

/**
 * Takes the snapshots of one Gathered for its single comparison: the meter and totals that
 * charged them and every position. A second use throws TypeError.
 */
export function takeGathered(gathered: Gathered): { readonly snaps: readonly Snap[]; readonly meter: DemandsWork; readonly totals: Totals } {
  const s = open(gathered);
  if (s.used) throw new TypeError("gathered evidence is compared once");
  s.used = true;
  return { snaps: s.snaps, meter: s.meter, totals: s.totals };
}

/**
 * The pin pass, then for strict the answer pass, each in demand order. Position d uses the route
 * of column d mod c. Each function is called as a plain function with exactly the checked q and no
 * receiver. A roster is snapshotted and charged to the totals as soon as it returns; a strict
 * reply's response is copied before its candidates are read, and the whole reply is owned before
 * the next call. Nothing is read from a reply but these fields. Host exceptions propagate.
 */
export function gather(
  mode: "probe" | "strict",
  requests: readonly Request[],
  routes: readonly Route[],
  meter: DemandsWork,
  totals: Totals,
): Gathered {
  const aw = DemandsWork.acquireMeter(meter);
  const rw = DemandsWork.responseMeter(meter);
  const work = ValueWork.budget(ResponseWork.valueMeter(rw));
  const c = routes.length;
  const count = requests.length;
  if (c === 0 && count !== 0) throw new TypeError("positions need columns");
  for (const q of requests) if (!isRequest(q)) throw new TypeError("expected checked Requests");

  // Pass 1: the caller's pins, once per position.
  const rosters = new Array<ReturnType<typeof snapshotRoster>>(count);
  for (let d = 0; d < count; d += 1) {
    const pins = routes[d % c]!.pins;
    AcquireWork.pin(aw);
    const roster: unknown = pins(requests[d]!);
    rosters[d] = snapshotRoster(work, roster, totals);
  }

  // Pass 2: a strict answer once per position. A probe never reaches an answer function.
  const supplied = new Array<Supplied | null>(count).fill(null);
  if (mode === "strict") {
    for (let d = 0; d < count; d += 1) {
      const answer = routes[d % c]!.answer;
      if (answer === null) throw new TypeError("a strict column needs an answer function");
      AcquireWork.answer(aw);
      const reply: unknown = answer(requests[d]!);
      if (typeof reply !== "object" || reply === null) throw new TypeError("a strict answer is an object with response and candidates");
      const fields = reply as Record<string, unknown>;
      supplied[d] = snapshotResponse(work, fields.response, () => fields.candidates, rw, totals);
    }
  }

  const snaps: Snap[] = [];
  for (let d = 0; d < count; d += 1) {
    snaps.push({ mode, request: requests[d]!, entries: rosters[d]!, lookup: routes[d % c]!.lookup, supplied: supplied[d]! });
  }
  return construct({ snaps: Object.freeze(snaps), meter, totals, used: false });
}
