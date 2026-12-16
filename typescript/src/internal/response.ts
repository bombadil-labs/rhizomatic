// Internal check for 3.19. Only ../response.ts can seal an individually valid response.
import { isUint8Array } from "node:util/types";
import { decodeAssertion, GENERATION, PROFILE, type AssertionBody, type Target } from "../assertion.ts";
import { inspectCoverage, isCoverage, type Coverage } from "../coverage.ts";
import { checkProof } from "../proof.ts";
import { inspectRequest, isRequest, RequestWork, responseType, sameRequest, type Request } from "../request.ts";
import { equal, ExecutionLimit, Work } from "../restricted.ts";
import { decodeValue, inspectValue, MAX_ITEM_OCTETS, ValueWork, type Value, type ValueInput } from "../value.ts";
import { Encounters } from "./identity.ts";
import type { Totals } from "./totals.ts";

/** Local ceilings of one call, inclusive. A private execution policy, not a wire rule. */
export const MAX_RESPONSE_CANDIDATES = 4_096;
export const MAX_RESPONSE_CANDIDATE_OCTETS = 16_777_216;
/** The largest standalone response this witness reads: the 3.2 item ceiling. */
export const MAX_RESPONSE_OCTETS = MAX_ITEM_OCTETS;

const PROOF_MEDIA = "application/cbor";

/**
 * Counts for one or more response checks. Framing, copies, hashing, comparisons, body decodes,
 * verifications and the fraction budget stay on the shared Work; typed nodes on ValueWork.
 * The meter only accumulates counts. Per-call limits and indexes never live here.
 */
export class ResponseWork {
  readonly #value: ValueWork;
  #candidates = 0;
  #octets = 0;
  #decodes = 0;
  #refused = 0;
  #repeats = 0;
  #addresses = 0;
  #encountered = 0;
  #inspected = 0;
  #cutoffs = 0;
  #times = 0;
  #rows = 0;
  #positions = 0;
  #proofs = 0;
  #retained = 0;
  #octetsRetained = 0;

  constructor(value: ValueWork = new ValueWork()) {
    ValueWork.budget(value); // TypeError for anything but a ValueWork.
    this.#value = value;
  }

  get value() { return this.#value; }
  get work() { return ValueWork.budget(this.#value); }
  /** Body candidates delivered, repeats and refused inputs included. */
  get candidates() { return this.#candidates; }
  /** Octets of those candidates. */
  get octets() { return this.#octets; }
  /** Candidate decodes under chapter 02, one per delivery, refused ones included. */
  get decodes() { return this.#decodes; }
  /** Candidates refused under chapter 02. They supply nothing. */
  get refused() { return this.#refused; }
  /** Accepted deliveries equal to the representative at their address. */
  get repeats() { return this.#repeats; }
  /** Distinct addresses of accepted candidates. */
  get addresses() { return this.#addresses; }
  /** Pinned observation and receipt bodies compared by their checked Refs, never decoded. */
  get encountered() { return this.#encountered; }
  /** Octets of decoded responses whose rows were read. */
  get inspected() { return this.#inspected; }
  /** Cutoff entries reduced, once per call. */
  get cutoffs() { return this.#cutoffs; }
  /** Supporting bodies whose time was checked, once per body. */
  get times() { return this.#times; }
  /** Rows checked. */
  get rows() { return this.#rows; }
  /** Direct pointer position checks. */
  get positions() { return this.#positions; }
  /** Proof rows given to the chapter 03 check. */
  get proofs() { return this.#proofs; }
  /** Distinct supporting bodies kept in individually valid results. */
  get retained() { return this.#retained; }
  /**
   * Octets kept in those results: body Refs and bytes, response bytes and digests. Excludes the
   * copy of the proof contents kept for each Proof row: at most one per row, each no longer than
   * the response bytes that already hold it.
   */
  get octetsRetained() { return this.#octetsRetained; }
  /** Assertion bodies accepted on the shared Work, by any operation that shares it. */
  get accepted() { return ValueWork.budget(this.#value).bodies; }
  /** SHA-256 calls on the shared Work. */
  get hashes() { return Work.hashCount(ValueWork.budget(this.#value)); }

  toJSON() {
    const work = ValueWork.budget(this.#value);
    return {
      candidates: this.#candidates,
      octets: this.#octets,
      decodes: this.#decodes,
      refused: this.#refused,
      repeats: this.#repeats,
      addresses: this.#addresses,
      encountered: this.#encountered,
      inspected: this.#inspected,
      cutoffs: this.#cutoffs,
      times: this.#times,
      rows: this.#rows,
      positions: this.#positions,
      proofs: this.#proofs,
      retained: this.#retained,
      octetsRetained: this.#octetsRetained,
      hashes: Work.hashCount(work),
      value: this.#value.toJSON(),
      work: work.toJSON(),
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static valueMeter(m: ResponseWork): ValueWork { return m.#value; }
  static candidate(m: ResponseWork, octets: number): void { m.#candidates++; m.#octets += octets; }
  static decode(m: ResponseWork): void { m.#decodes++; }
  static refuse(m: ResponseWork): void { m.#refused++; }
  static repeat(m: ResponseWork): void { m.#repeats++; }
  static address(m: ResponseWork): void { m.#addresses++; }
  static encounter(m: ResponseWork): void { m.#encountered++; }
  static inspect(m: ResponseWork, octets: number): void { m.#inspected += octets; }
  static cutoff(m: ResponseWork): void { m.#cutoffs++; }
  static time(m: ResponseWork): void { m.#times++; }
  static row(m: ResponseWork): void { m.#rows++; }
  static position(m: ResponseWork): void { m.#positions++; }
  static proof(m: ResponseWork): void { m.#proofs++; }
  static retain(m: ResponseWork, bodies: number, octets: number): void {
    m.#retained += bodies;
    m.#octetsRetained += octets;
  }
}

// ---------------------------------------------------------------------------------------------
// The checked result

export interface KeptBody {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
}
export interface KeptRow {
  /** Index of the supporting body in State.bodies. */
  readonly body: number;
  /** The pointer position for a Pointer row, otherwise null. */
  readonly position: number | null;
  /** The exact proof contents for a Proof row, otherwise null. */
  readonly proof: Uint8Array | null;
}
export interface State {
  readonly coverage: Coverage;
  readonly request: Request;
  readonly value: Value;
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  /** Distinct supporting bodies, in order of first use by a row. */
  readonly bodies: readonly KeptBody[];
  /** One entry per result row, in result order. */
  readonly rows: readonly KeptRow[];
}

// ---------------------------------------------------------------------------------------------
// Host inputs

/** The real view extent of a caller Uint8Array, read once, or null for another kind of value. */
function extent(value: unknown): number | null {
  if (!isUint8Array(value)) return null;
  return Reflect.get(Uint8Array.prototype, "length", value) as number;
}

/** A private copy of exactly length octets from the real view. */
function own(work: Work, value: Uint8Array, length: number): Uint8Array {
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", value);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", value);
  Work.copy(work, length);
  return new Uint8Array(new Uint8Array(buffer, offset, length));
}

// A proxy around an array can report a length that no actual array could have.
function arrayLength(array: readonly unknown[]): number {
  const n = array.length;
  if (!Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");

// ---------------------------------------------------------------------------------------------
// Accepted bodies

/** One accepted candidate body at its real Ref. */
interface Held {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
  readonly body: AssertionBody;
  /** Cached time decision for this body under q, checked once. */
  admitted: boolean | undefined;
  /** Index in the kept bodies, or -1 while no row has used it. */
  slot: number;
}

/** The tightest inclusive bounds of all cutoffs on a timed body, and their conjunction for untimed. */
interface Window {
  readonly lo: bigint | null;
  readonly hi: bigint | null;
  readonly untimed: boolean;
  /** null for history, or the effective time of a validity read. */
  readonly at: bigint | null;
}

/** Reduce the cutoffs of q once. Times are integers, so every op becomes an inclusive bound. */
function windowOf(m: ResponseWork, cutoffs: readonly (readonly [number, bigint, boolean])[], at: bigint | null): Window {
  let lo: bigint | null = null;
  let hi: bigint | null = null;
  let untimed = true;
  const raise = (t: bigint) => { if (lo === null || t > lo) lo = t; };
  const lower = (t: bigint) => { if (hi === null || t < hi) hi = t; };
  for (const [op, t, include] of cutoffs) {
    ResponseWork.cutoff(m);
    untimed &&= include;
    switch (op) {
      case 0: lower(t - 1n); break;
      case 1: lower(t); break;
      case 2: raise(t); lower(t); break;
      case 3: raise(t); break;
      case 4: raise(t + 1n); break;
      default: throw new Error("a checked request holds an unknown cutoff op");
    }
  }
  return { lo, hi, untimed, at };
}

function admits(w: Window, body: AssertionBody): boolean {
  if (w.at !== null) {
    if (body.lower !== null && body.lower > w.at) return false;
    if (body.upper !== null && body.upper <= w.at) return false;
  }
  const t = body.authored;
  if (t === null) return w.untimed;
  return (w.lo === null || t >= w.lo) && (w.hi === null || t <= w.hi);
}

// ---------------------------------------------------------------------------------------------
// Field comparison on inspected rows. The response was decoded at its exact result type, so each
// record is a sequence of [name, input] pairs in canonical name order and every field is present.

type Fields = readonly (readonly [string, ValueInput])[];
const fieldsOf = (x: ValueInput) => x as unknown as Fields;
const at = (r: Fields, i: number) => r[i]![1];
function named(r: Fields, name: string): ValueInput | undefined {
  for (const [n, v] of r) if (n === name) return v;
  return undefined;
}

/** Typed equality of two inspections of one checked type: exact bytes, integers and text. */
function sameInput(a: unknown, b: unknown): boolean {
  if (a instanceof Uint8Array || b instanceof Uint8Array) {
    return a instanceof Uint8Array && b instanceof Uint8Array && equal(a, b);
  }
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!sameInput(a[i], b[i])) return false;
    return true;
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const kx = Object.keys(x);
  if (kx.length !== Object.keys(y).length) return false;
  for (const k of kx) if (!Object.hasOwn(y, k) || !sameInput(x[k], y[k])) return false;
  return true;
}

/** Two checked Targets: the same variant and every field equal. Numbers are reduced on both sides. */
function sameTarget(a: Target, b: Target): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case "bool": return a.value === (b as typeof a).value;
    case "number": return a.numerator === (b as typeof a).numerator && a.denominator === (b as typeof a).denominator;
    case "text": return a.value === (b as typeof a).value;
    case "bytes": return a.media === (b as typeof a).media && equal(a.contents, (b as typeof a).contents);
    case "time": return a.microseconds === (b as typeof a).microseconds;
    case "entity": return equal(a.name, (b as typeof a).name);
    case "ref": return equal(a.address, (b as typeof a).address);
    case "key": return equal(a.key, (b as typeof a).key);
    case "external": {
      const y = b as typeof a;
      return a.scheme === y.scheme && a.locator === y.locator && a.version === y.version;
    }
    case "occurrence": return equal(a.address, (b as typeof a).address) && a.position === (b as typeof a).position;
  }
}

const refOf = (x: ValueInput) => (x as { readonly kind: "ref"; readonly address: Uint8Array }).address;
const keyOf = (x: ValueInput) => (x as { readonly kind: "key"; readonly key: Uint8Array }).key;
const textOf = (x: ValueInput) => (x as { readonly kind: "text"; readonly value: string }).value;

/** An Option(Time) or Option(Text) input against the body's value, null for None. */
function sameOption(x: ValueInput, body: bigint | string | null): boolean {
  const o = x as { readonly kind: "none" } | { readonly kind: "some"; readonly value: ValueInput };
  if (o.kind === "none") return body === null;
  if (body === null) return false;
  const v = o.value as { readonly kind: string; readonly microseconds?: bigint; readonly value?: string };
  return v.kind === "time" ? v.microseconds === body : v.value === body;
}

// ---------------------------------------------------------------------------------------------
// The check

export type Outcome =
  | { readonly kind: "checked"; readonly state: State; readonly retained: number }
  | { readonly kind: "identity-conflict" }
  | { readonly kind: "incomplete" };

const INCOMPLETE = Object.freeze({ kind: "incomplete" } as const);
const CONFLICT = Object.freeze({ kind: "identity-conflict" } as const);

// Sealing. Only a state checked without a label can be sealed, and only once. The public module
// installs its private constructor here when it loads.
const unsealed = new WeakSet<State>();
let sealer: ((state: State) => object) | null = null;

/** Called once by ../response.ts. */
export function installSeal(f: (state: State) => object): void {
  if (sealer !== null) throw new TypeError("the response seal is already installed");
  sealer = f;
}

/** Seals a fresh unlabelled individually valid response once and charges what it retains. */
export function seal(outcome: Outcome, meter: ResponseWork): object {
  if (outcome.kind !== "checked" || !unsealed.has(outcome.state) || sealer === null) {
    throw new TypeError("only a fresh unlabelled check can be sealed");
  }
  unsealed.delete(outcome.state);
  ResponseWork.retain(meter, outcome.state.bodies.length, outcome.retained);
  return sealer(outcome.state);
}

/** Internal check. Only the collision tests supply a label function. */
export function run(
  request: Request,
  coverage: Coverage,
  response: Uint8Array | null,
  candidates: readonly Uint8Array[],
  meter: ResponseWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
): Outcome {
  // Handles first: the private brands, before any caller field is read.
  const work = ValueWork.budget(ResponseWork.valueMeter(meter));
  if (!isRequest(request)) throw new TypeError("the request must be a checked Request");
  if (!isCoverage(coverage)) throw new TypeError("the coverage must be a Coverage from decideCoverage");
  const { input, copies } = snapshotResponse(work, response, candidates, meter, null);
  return check(request, coverage, input, decodeCandidates(copies, meter), meter, label);
}

/** One strict demand's private copies: the response or null, then every candidate as read. */
export interface Supplied {
  readonly input: Uint8Array | null;
  readonly copies: readonly Uint8Array[];
}

/**
 * The response size and one private copy before any candidate is read; then the candidate count
 * before any entry, and one stable copy of each entry as read. A comparison over several demands
 * also charges its joint totals.
 */
export function snapshotResponse(
  work: Work,
  response: unknown,
  candidates: unknown,
  meter: ResponseWork,
  totals: Totals | null,
): Supplied {
  let input: Uint8Array | null = null;
  if (response !== null) {
    const length = extent(response);
    if (length === null) throw new TypeError("the response must be a Uint8Array or an explicit null");
    if (length > MAX_RESPONSE_OCTETS) throw new ExecutionLimit(`a response exceeds ${MAX_RESPONSE_OCTETS} octets`);
    totals?.octets(length);
    input = own(work, response as Uint8Array, length);
  }
  if (!Array.isArray(candidates)) throw new TypeError("the candidates must be an array");
  const count = arrayLength(candidates);
  if (count > MAX_RESPONSE_CANDIDATES) {
    throw new ExecutionLimit(`a response check reads more than ${MAX_RESPONSE_CANDIDATES} candidates`);
  }
  totals?.candidates(count);
  const copies: Uint8Array[] = [];
  let octets = 0;
  for (let i = 0; i < count; i += 1) {
    const entry: unknown = candidates[i];
    const length = extent(entry);
    if (length === null) throw new TypeError("each candidate must be a Uint8Array");
    octets += length;
    if (octets > MAX_RESPONSE_CANDIDATE_OCTETS) {
      throw new ExecutionLimit(`a response check reads more than ${MAX_RESPONSE_CANDIDATE_OCTETS} candidate octets`);
    }
    totals?.octets(length);
    ResponseWork.candidate(meter, length);
    copies.push(own(work, entry as Uint8Array, length));
  }
  return { input, copies };
}

/** One candidate accepted under chapter 02 at its recomputed Ref. */
export interface Accepted {
  readonly ref: Uint8Array;
  readonly bytes: Uint8Array;
  readonly body: AssertionBody;
}

/** Each copy decoded once under chapter 02. A refused candidate supplies nothing. */
export function decodeCandidates(copies: readonly Uint8Array[], meter: ResponseWork): Accepted[] {
  const work = ValueWork.budget(ResponseWork.valueMeter(meter));
  const accepted: Accepted[] = [];
  for (const copy of copies) {
    ResponseWork.decode(meter);
    const decoded = decodeAssertion(copy, undefined, work);
    if (!decoded.ok) {
      ResponseWork.refuse(meter);
      continue;
    }
    accepted.push({ ref: decoded.ref, bytes: copy, body: decoded.body });
  }
  return accepted;
}

/**
 * The individual check over already decoded candidates: encountered identity, coverage agreement,
 * the typed response and its digest, then every row.
 */
export function check(
  request: Request,
  coverage: Coverage,
  input: Uint8Array | null,
  accepted: readonly Accepted[],
  meter: ResponseWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
): Outcome {
  const vw = ResponseWork.valueMeter(meter);
  const work = ValueWork.budget(vw);

  // Encountered identity: every accepted candidate and every pinned coverage body, one
  // representative per address. Symbolic labels file bodies for this comparison only.
  const identity = new Encounters(work, label);
  const held = new Map<string, Held>();
  for (const a of accepted) {
    if (identity.encounter(a.ref, a.bytes) === "repeat") ResponseWork.repeat(meter);
    // Support is filed only at the real recomputed Ref, never at a label.
    const k = latin1(a.ref);
    if (!held.has(k)) {
      ResponseWork.address(meter);
      held.set(k, { ref: a.ref, bytes: a.bytes, body: a.body, admitted: undefined, slot: -1 });
    }
  }
  const fields = inspectCoverage(coverage);
  for (const issuer of fields.issuers) {
    for (const kept of issuer.receipt === null ? [issuer.observation] : [issuer.observation, issuer.receipt]) {
      ResponseWork.encounter(meter);
      identity.encounter(kept.ref, kept.bytes); // compared, never filed as component membership
    }
  }
  if (identity.conflict) return CONFLICT;

  // Coverage for the entire expected q, a complete disposition and an explicit response.
  if (!sameRequest(request, fields.request, new RequestWork(vw))) return INCOMPLETE;
  if (fields.disposition !== "complete" || fields.digest === null) return INCOMPLETE;
  if (input === null) return INCOMPLETE;
  const decoded = decodeValue(input, responseType(request), vw);
  if (!decoded.ok) return INCOMPLETE;
  if (!equal(decoded.digest, fields.digest)) return INCOMPLETE;

  // Rows, each against its own supporting body in this component's candidates.
  const q = inspectRequest(request);
  const want = inspectValue(q.key).value;
  const keyFields = fieldsOf(want);
  const window = windowOf(meter, q.cutoffs, q.at);
  ResponseWork.inspect(meter, input.length);
  const rows = inspectValue(decoded.value).value as readonly ValueInput[];

  const bodies: KeptBody[] = [];
  const kept: KeptRow[] = [];
  const support = (address: Uint8Array): Held | null => {
    const h = held.get(latin1(address));
    if (h === undefined) return null;
    if (h.admitted === undefined) {
      ResponseWork.time(meter);
      h.admitted = admits(window, h.body);
    }
    return h.admitted ? h : null;
  };

  for (const raw of rows) {
    ResponseWork.row(meter);
    const row = fieldsOf(raw);
    if (!sameInput(at(row, 0), want)) return INCOMPLETE; // the complete attached key on every row
    const v = fieldsOf(at(row, 1));
    let h: Held | null;
    let position: number | null = null;
    let proof: Uint8Array | null = null;
    switch (q.index) {
      case "body":
      case "author":
      case "all": {
        // Header: author, authored, generation, lower, profile, ref, upper.
        const ref = refOf(at(v, 5));
        if (q.index === "body" && !equal(ref, refOf(at(keyFields, 0)))) return INCOMPLETE;
        if (q.index === "author" && !equal(keyOf(at(v, 0)), keyOf(at(keyFields, 0)))) return INCOMPLETE;
        h = support(ref);
        if (h === null || !sameHeader(v, h.body)) return INCOMPLETE;
        break;
      }
      case "pointers":
      case "incoming":
      case "location": {
        // Pointer: context, position, ref, role, target.
        const ref = refOf(at(v, 2));
        const target = at(v, 4) as Target;
        if (q.index === "pointers") {
          if (!equal(ref, refOf(at(keyFields, 0)))) return INCOMPLETE;
        } else if (q.index === "incoming") {
          if (!sameTarget(target, named(keyFields, "target") as Target)) return INCOMPLETE;
          const role = named(keyFields, "role");
          if (role !== undefined && textOf(role) !== textOf(at(v, 3))) return INCOMPLETE;
          const context = named(keyFields, "context");
          if (context !== undefined && !sameInput(context, at(v, 0))) return INCOMPLETE;
        } else {
          // location: locator, scheme. The row keeps the body's exact version below.
          if (target.kind !== "external") return INCOMPLETE;
          if (target.locator !== textOf(at(keyFields, 0)) || target.scheme !== textOf(at(keyFields, 1))) return INCOMPLETE;
        }
        h = support(ref);
        if (h === null) return INCOMPLETE;
        const n = at(v, 1) as { readonly numerator: bigint; readonly denominator: bigint };
        ResponseWork.position(meter);
        if (n.denominator !== 1n || n.numerator < 0n || n.numerator >= BigInt(h.body.pointers.length)) return INCOMPLETE;
        position = Number(n.numerator);
        const p = h.body.pointers[position]!; // direct access, never a scan
        if (textOf(at(v, 3)) !== p.role || !sameOption(at(v, 0), p.context) || !sameTarget(target, p.target)) {
          return INCOMPLETE;
        }
        break;
      }
      case "proof": {
        // Proof: proof, ref, signer. Verified against the already accepted body.
        const ref = refOf(at(v, 1));
        if (!equal(ref, refOf(at(keyFields, 0)))) return INCOMPLETE;
        const bytes = at(v, 0) as { readonly media: string; readonly contents: Uint8Array };
        if (bytes.media !== PROOF_MEDIA) return INCOMPLETE;
        h = support(ref);
        if (h === null) return INCOMPLETE;
        ResponseWork.proof(meter);
        const check = checkProof(h.ref, h.body.author, bytes.contents, work);
        if (!check.ok || !equal(check.signer, keyOf(at(v, 2)))) return INCOMPLETE;
        proof = bytes.contents;
        break;
      }
    }
    if (h.slot === -1) {
      h.slot = bodies.length;
      bodies.push({ ref: h.ref, bytes: h.bytes });
    }
    kept.push({ body: h.slot, position, proof });
  }

  let retained = input.length + decoded.digest.length;
  for (const b of bodies) retained += b.ref.length + b.bytes.length;
  const state: State = {
    coverage,
    request,
    value: decoded.value,
    bytes: input,
    digest: decoded.digest,
    bodies,
    rows: kept,
  };
  if (label === null) unsealed.add(state);
  return { kind: "checked", retained, state };
}

/** Every Header field reconstructed from the accepted body. The row's ref was already matched. */
function sameHeader(v: Fields, body: AssertionBody): boolean {
  const generation = at(v, 2) as { readonly numerator: bigint; readonly denominator: bigint };
  return (
    equal(keyOf(at(v, 0)), body.author) &&
    sameOption(at(v, 1), body.authored) &&
    generation.numerator === BigInt(GENERATION) && generation.denominator === 1n &&
    sameOption(at(v, 3), body.lower) &&
    textOf(at(v, 4)) === PROFILE &&
    sameOption(at(v, 6), body.upper)
  );
}
