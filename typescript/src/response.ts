// Individual response evidence: the individual strict-read check of spec/alg2/04-coverage.md §4
// with §§1–3, 05 and 06 §§1, 3–4, under the local policy of docs/alg2/3-19-response.md.
//
// checkResponse takes an expected checked q, a successful Coverage for it, one standalone typed
// response as octets (or an explicit null when none was delivered) and the candidate assertion
// bytes supplied for this demand in this component. It decides whether that one response is
// **individually valid**: identity conflicts first, then coverage agreement, the exact typed
// response and its digest, then every row against its own supporting body. Binding, transport,
// page assembly, probe rows, consistency within and across responses and discovery are not here.
// The caller fixes the authorized component snapshot and any batch permission required for all.
// An individually valid response is not a successful read: a later consistency check over the
// instruction can still refuse it.
//
// A semantic refusal is a returned reason with no partial evidence. Forged handles and malformed
// host inputs throw TypeError. A local limit throws ExecutionLimit. Host errors propagate.

import type { Coverage } from "./coverage.ts";
import type { Request } from "./request.ts";
import type { Value } from "./value.ts";
import { installSeal, ResponseWork, run, seal, type State } from "./internal/response.ts";

export {
  ResponseWork, MAX_RESPONSE_CANDIDATES, MAX_RESPONSE_CANDIDATE_OCTETS, MAX_RESPONSE_OCTETS,
} from "./internal/response.ts";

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

const sealed = Symbol("individually valid response");
let construct: (state: State) => IndividualResponse;
let open: (response: unknown) => State;

/** One individually valid response. Its evidence is private; inspection returns fresh copies. */
export class IndividualResponse {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only checkResponse produces an IndividualResponse");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new IndividualResponse(sealed, state);
    open = (response) => {
      if (typeof response !== "object" || response === null || !(#state in response)) {
        throw new TypeError("expected an IndividualResponse from checkResponse");
      }
      return (response as IndividualResponse).#state;
    };
  }
}

// Only a fresh state checked without a label reaches this constructor (internal seal).
installSeal((state) => construct(state));

export function isIndividualResponse(x: unknown): x is IndividualResponse {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks one supplied response for one expected q in one component (see the module comment).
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
  const outcome = run(request, coverage, response, candidates, meter, null);
  if (outcome.kind !== "checked") return { ok: false, reason: outcome.kind };
  return { ok: true, response: seal(outcome, meter) as IndividualResponse };
}

/** Fresh copies of every field. No returned array changes the result or a later inspection. */
export function inspectResponse(response: IndividualResponse): ResponseFields {
  const s = open(response);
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
  const s = open(response);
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
