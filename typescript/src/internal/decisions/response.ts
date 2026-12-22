// The individually valid response of one request and its sealed rows: spec/alg2/04-coverage.md §4
// and 06-receipts.md §4.

import { isRequest, type Request } from "../../request.ts";
import { requireExportKey } from "../export.ts";
import { type Value, ValueWork } from "../../value.ts";
import { type Answer, implied, type ImpliedWork } from "../implied.ts";
import {
  check, decodeCandidates, type Outcome as ResponseOutcome, ResponseWork, snapshotResponse,
  type State as ResponseState,
} from "../response.ts";
import { type Coverage, inspectCoverage, isCoverage } from "./coverage.ts";
import type { Position } from "./position.ts";

/** Fresh copies of an individually valid response. Handles are immutable. */
export interface ResponseFields {
  readonly coverage: Coverage;
  readonly request: Request;
  /** The checked typed Set, usable by relational operations as it is. */
  readonly value: Value;
  /** The exact standalone response octets. */
  readonly bytes: Uint8Array;
  /** Their SHA-256, equal to the agreed commitment. */
  readonly digest: Uint8Array;
  /** The number of result rows. */
  readonly rows: number;
  /** The distinct supporting bodies, in order of first use by a row. */
  readonly bodies: { readonly ref: Uint8Array; readonly bytes: Uint8Array }[];
}

/** The evidence behind one row: its supporting body and, by row kind, its position or proof. */
export interface RowEvidence {
  readonly ref: Uint8Array;
  readonly body: Uint8Array;
  /** The pointer position within the body for a Pointer row, otherwise null. */
  readonly position: number | null;
  /** The exact verified proof contents for a Proof row, otherwise null. */
  readonly proof: Uint8Array | null;
}

export type ResponseResult =
  | { readonly ok: true; readonly response: IndividualResponse }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

const sealedResponse = Symbol("individually valid response");
export let constructResponse: (state: ResponseState) => IndividualResponse;
export let openResponse: (response: unknown) => ResponseState;

/** One individually valid response. Its evidence is private; inspection returns fresh copies. */
export class IndividualResponse {
  readonly #state: ResponseState;
  private constructor(token: typeof sealedResponse, state: ResponseState) {
    if (token !== sealedResponse) throw new TypeError("expected an individually checked response");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructResponse = (state) => new IndividualResponse(sealedResponse, state);
    openResponse = (response) => {
      if (typeof response !== "object" || response === null || !(#state in response)) {
        throw new TypeError("expected an IndividualResponse from checkResponse");
      }
      return (response as IndividualResponse).#state;
    };
  }
}

export function isIndividualResponse(x: unknown): x is IndividualResponse {
  try {
    openResponse(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks one supplied response for one expected q in one component (see ../../response.ts).
 * Order: handles; the response size and copy; the candidate count, then each candidate copied
 * as read; identity over accepted candidates and the pinned coverage bodies; coverage agreement;
 * the typed response at the exact result type and its digest; then each row in result order.
 */
export function checkResponse(
  request: Request,
  coverage: Coverage,
  response: Uint8Array | null,
  candidates: readonly Uint8Array[],
  meter: ResponseWork = new ResponseWork(),
): ResponseResult {
  const outcome = runResponse(request, coverage, response, candidates, meter, null);
  if (outcome.kind !== "checked") return { ok: false, reason: outcome.kind };
  ResponseWork.retain(meter, outcome.state.bodies.length, outcome.retained, outcome.pointers);
  return { ok: true, response: constructResponse(outcome.state) };
}

/** Fresh copies of every field. No returned array changes the result or a later inspection. */
export function inspectResponse(response: IndividualResponse): ResponseFields {
  const s = openResponse(response);
  return {
    coverage: s.coverage,
    request: s.request,
    value: s.value,
    bytes: new Uint8Array(s.bytes),
    digest: new Uint8Array(s.digest),
    rows: s.rows.length,
    bodies: s.bodies.map((b) => ({ ref: new Uint8Array(b.ref), bytes: new Uint8Array(b.bytes) })),
  };
}

/**
 * The evidence for the row at a zero-based result position, by direct access. Fresh copies.
 * A position that is not an integer within the result throws RangeError.
 */
export function rowEvidence(response: IndividualResponse, position: number): RowEvidence {
  const s = openResponse(response);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= s.rows.length) {
    throw new RangeError("a row position must be an integer within the result");
  }
  const row = s.rows[position]!;
  const body = s.bodies[row.body]!;
  return {
    ref: new Uint8Array(body.ref),
    body: new Uint8Array(body.bytes),
    position: row.position,
    proof: row.proof === null ? null : new Uint8Array(row.proof),
  };
}

/**
 * The supporting bodies of an individually valid response for the Replay sender of ../export.ts
 * alone, which holds the key (TypeError otherwise): the distinct kept bodies, in order of first use
 * by a row, and for each row in result (typed) order the index of its body there. Rows of one
 * response index one shared body. Borrowed, never copied. A forged handle throws TypeError.
 */
export function responseBodies(key: unknown, response: unknown): {
  readonly bodies: readonly { readonly bytes: Uint8Array }[];
  readonly rows: readonly { readonly body: number }[];
} {
  requireExportKey(key);
  const { bodies, rows } = openResponse(response);
  return { bodies, rows };
}

/**
 * The checked q and typed Set of an individually valid response, read without copying any bytes
 * or evidence (docs/alg2/3-23-strict.md). Both are immutable handles. A forged handle throws
 * TypeError.
 */
export function responseValue(response: IndividualResponse): { readonly request: Request; readonly value: Value } {
  const s = openResponse(response);
  return { request: s.request, value: s.value };
}

/** Internal check. Only the collision tests supply a label function. */
export function runResponse(
  request: Request,
  coverage: Coverage,
  response: Uint8Array | null,
  candidates: readonly Uint8Array[],
  meter: ResponseWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
): ResponseOutcome {
  // Handles first: the private brands, before any caller field is read.
  const work = ValueWork.budget(ResponseWork.valueMeter(meter));
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
  if (!isCoverage(coverage)) throw new TypeError("the coverage must be a Coverage from decideCoverage");
  const { input, copies } = snapshotResponse(work, response, () => candidates, meter, null);
  const accepted = decodeCandidates(copies, meter);
  return check(request, coverage, inspectCoverage(coverage), input, accepted, meter, label);
}

/** The row count of a checked strict Position's response. */
export function responseRows(p: Position): number {
  if (p.response === null || !p.response.ok) throw new Error("a checked strict Position");
  return openResponse(p.response.response).rows.length;
}

// The implied-row test (3.21) over the sealed responses of a passed comparison.

/**
 * Whether every strict response among the positions holds every row implied in its scope by the
 * witnesses of all of them (see ../implied.ts). A probe position has a null response. Opens only
 * genuine IndividualResponse handles; a forgery throws TypeError before any work. Returns a bare
 * decision and produces no handle: only the public checkImplied in ../../demands.ts, which opens a
 * genuine Demands, turns it into a result.
 */
export function runImplied(
  positions: readonly { readonly request: Request; readonly response: IndividualResponse | null }[],
  meter: ImpliedWork,
): boolean {
  // Keep opened states in our own array. An input array can override map or choose
  // its result constructor and thereby retain the callback results.
  const answers: Answer[] = [];
  for (const { request, response } of positions) {
    if (!isRequest(request)) throw new TypeError("expected a checked Request");
    const state = response === null ? null : openResponse(response);
    if (state !== null && state.request !== request) throw new TypeError("a response belongs to another request");
    answers.push({ request, state });
  }
  return implied(answers, meter);
}
