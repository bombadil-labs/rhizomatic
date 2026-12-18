// Whether the recipient authorized the same question as a prior report (spec/alg2/15-replay.md §4
// steps 1–2) under the local policy of docs/alg2/4-18-replay-question.md. ../question.ts holds the
// public exports and documents the entry; the driver that binds lives in ./calls.ts, which alone
// holds the key this module checks. The sealed description, its constructor and the limits a test
// lowers never leave here.
//
// beginQuestion makes the checks before binding: host arguments, then the four address links, then
// the context. finishQuestion makes the checks after one successful binding: the root bytes, the
// revisions and the reconstruction of every recorded q. Nothing here binds, routes, decides, looks
// up an issuer, checks a proof, executes or verifies.

import { basisDigest, isBasis, type BasisItem } from "./basis.ts";
import { requireCallsKey } from "./calls.ts";
import { identityDigest, identityKind, isInvocationIdentity, type InvocationIdentity } from "./invocation.ts";
import {
  evaluationContext, evaluationInvocation, evaluationQuestion, evaluationRequests, evaluationRevision, evaluationRevisions, extent, isReplayItem,
  replayBasis, replayEvaluation, replayItemDigest, replayItemKind, type ReplayItem,
} from "./replay.ts";
import { boundColumns, compareOctets, orderNames } from "./retain.ts";
import { compareRootWith, loweredRoot, ROOT_LIMITS, RootWork, type RootBinding, type RootLimits } from "./root.ts";
import { lowered, PROGRAM_LIMITS, type BoundRoot, type ProgramLimits } from "./program.ts";
import { prefixRevision, RequestWork, sizeKeyQuestion, type Request } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { isRecordValue, isValue, sameCanonical, ValueWork, type Value } from "../value.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/** The private ceiling of one check, inclusive. It bounds work here and adds no wire rule. */
export interface QuestionLimits {
  /** Octets across every reconstructed q of one check, each entry's q charged once in full. */
  readonly questions: number;
}

export const QUESTION_LIMITS: QuestionLimits = Object.freeze({ questions: 16_777_216 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredQuestion(limits: unknown): QuestionLimits {
  if (limits === QUESTION_LIMITS) return QUESTION_LIMITS;
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(QUESTION_LIMITS) as (keyof QuestionLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > QUESTION_LIMITS[k]) throw new TypeError("a private limit can only be lowered");
    out[k] = n;
  }
  return Object.freeze(out as unknown as QuestionLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    checks: 0, matches: 0, negatives: 0,
    digestComparisons: 0, digestOctets: 0,
    contexts: 0,
    bindings: 0, refusals: 0,
    appearances: 0, names: 0, nameOctets: 0, nameComparisons: 0, nameCompared: 0,
    revisionComparisons: 0, revisionCompared: 0,
    questions: 0, built: 0, questionOctets: 0,
    links: 0, lookups: 0, positions: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;
let rootOfMeter: (meter: QuestionWork) => RootWork;
let valueOfMeter: (meter: QuestionWork) => ValueWork;
let requestOfMeter: (meter: QuestionWork) => RequestWork;

/**
 * Counts of checks that match a prior report's question with the recipient's own. It only
 * accumulates; every allowance belongs to one check. The 4.7 work (preflight, binding walk,
 * decisions, root sizing, writing and hashing, and the byte comparison with the received root)
 * counts on root exactly as a 4.7 meter would; the context comparison on value; the typed key
 * checks and the q writer on request. Nothing a caller reads changes a check.
 */
export class QuestionWork {
  readonly #counts = counters();
  readonly #root = new RootWork();
  readonly #value = new ValueWork();
  readonly #request = new RequestWork();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a QuestionWork");
      return (meter as QuestionWork).#counts;
    };
    rootOfMeter = (meter) => meter.#root;
    valueOfMeter = (meter) => meter.#value;
    requestOfMeter = (meter) => meter.#request;
  }

  /** The 4.7 work: binding, the root item and its comparison with the received root. */
  get root() { return this.#root; }
  /** The typed work of comparing the two contexts. */
  get value() { return this.#value; }
  /** The key schema checks, the temporary key pairs and every q written. */
  get request() { return this.#request; }
  /** Checks begun after every host argument passed; matches; negative answers. */
  get checks() { return this.#counts.checks; }
  get matches() { return this.#counts.matches; }
  get negatives() { return this.#counts.negatives; }
  /** 32-octet digest comparisons and the octets they examined, through the first difference. */
  get digestComparisons() { return this.#counts.digestComparisons; }
  get digestOctets() { return this.#counts.digestOctets; }
  /** Context comparisons begun. */
  get contexts() { return this.#counts.contexts; }
  /** Bindings begun after the selection and batch flag passed, and those refused. */
  get bindings() { return this.#counts.bindings; }
  get refusals() { return this.#counts.refusals; }
  /** Bound name appearances examined, distinct names, their prepared UTF-8 octets, and the ordering comparisons with their octets. */
  get appearances() { return this.#counts.appearances; }
  get names() { return this.#counts.names; }
  get nameOctets() { return this.#counts.nameOctets; }
  get nameComparisons() { return this.#counts.nameComparisons; }
  get nameCompared() { return this.#counts.nameCompared; }
  /** Comparisons with the received revision list (the count, each name, each revision) and the octets examined. */
  get revisionComparisons() { return this.#counts.revisionComparisons; }
  get revisionCompared() { return this.#counts.revisionCompared; }
  /** Questions sized, questions built and the octets charged to the allowance. */
  get questions() { return this.#counts.questions; }
  get built() { return this.#counts.built; }
  get questionOctets() { return this.#counts.questionOctets; }
  /** Positions sealed in descriptions, inspections by position and the positions they examined. */
  get links() { return this.#counts.links; }
  get lookups() { return this.#counts.lookups; }
  get positions() { return this.#counts.positions; }

  /** An independent snapshot of this meter's own counts; root, value and request give theirs. */
  toJSON() {
    return { ...this.#counts };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed description

interface DescriptionState {
  readonly replay: ReplayItem;
  readonly evaluation: ReplayItem;
  readonly basis: BasisItem;
  readonly invocation: InvocationIdentity;
  readonly root: RootBinding;
  /** The recipient's table column of each revision position. */
  readonly columns: Int32Array;
  /** The revision position and the table column of each request position, and its q. */
  readonly requestRevisions: Int32Array;
  readonly requestColumns: Int32Array;
  readonly questions: readonly Request[];
}

const sealedDescription = Symbol("replay question");
let constructDescription: (state: DescriptionState) => ReplayQuestion;
let openDescription: (x: unknown) => DescriptionState | null;

/**
 * A local description of one match (docs/alg2/4-18-replay-question.md): the four supplied items, the
 * recipient's reconstructed root binding, the table column behind each revision and the complete q
 * of each recorded request. Its contents are still claims: it marks nothing verified, grants
 * nothing and has no wire form. Immutable.
 */
export class ReplayQuestion {
  readonly #state: DescriptionState;
  private constructor(token: typeof sealedDescription, state: DescriptionState) {
    if (token !== sealedDescription) throw new TypeError("only a matching check describes a question");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructDescription = (state) => new ReplayQuestion(sealedDescription, state);
    openDescription = (x) => (typeof x === "object" && x !== null && #state in x ? (x as ReplayQuestion).#state : null);
  }
}

function descriptionOf(x: unknown): DescriptionState {
  const s = openDescription(x);
  if (s === null) throw new TypeError("expected a ReplayQuestion");
  return s;
}
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the description");
  return i;
}

/** Whether x is a genuine description. Reads no caller-defined property. */
export function isReplayQuestion(x: unknown): x is ReplayQuestion { return openDescription(x) !== null; }
/** The four supplied items, shared sealed handles. */
export function questionReplay(x: ReplayQuestion): ReplayItem { return descriptionOf(x).replay; }
export function questionEvaluation(x: ReplayQuestion): ReplayItem { return descriptionOf(x).evaluation; }
export function questionBasis(x: ReplayQuestion): BasisItem { return descriptionOf(x).basis; }
export function questionInvocation(x: ReplayQuestion): InvocationIdentity { return descriptionOf(x).invocation; }
/** The recipient's reconstructed root binding, a shared sealed handle. */
export function questionRoot(x: ReplayQuestion): RootBinding { return descriptionOf(x).root; }
/** The number of revisions and of requests, equal to the evaluation's. */
export function questionRevisions(x: ReplayQuestion): number { return descriptionOf(x).columns.length; }
export function questionRequests(x: ReplayQuestion): number { return descriptionOf(x).questions.length; }

/** The recipient's original table position behind revision position i. One position examined. */
export function questionRevisionColumn(x: ReplayQuestion, i: number, meter: QuestionWork = new QuestionWork()): number {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const j = s.columns[position(i, s.columns.length)]!;
  c.lookups++;
  c.positions++;
  return j;
}

/**
 * Request position p: its revision position, the recipient's table position behind it and its
 * complete sealed q, shared, in a fresh record. One position examined.
 */
export function questionRequest(x: ReplayQuestion, p: number, meter: QuestionWork = new QuestionWork()): {
  readonly revision: number; readonly column: number; readonly question: Request;
} {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const k = position(p, s.questions.length);
  c.lookups++;
  c.positions++;
  return { revision: s.requestRevisions[k]!, column: s.requestColumns[k]!, question: s.questions[k]! };
}

// ---------------------------------------------------------------------------------------------
// The check before binding

export type MatchQuestionResult =
  | { readonly ok: true; readonly description: ReplayQuestion }
  | { readonly ok: false };

export const NEGATIVE: MatchQuestionResult = Object.freeze({ ok: false });

/** What the checks before binding established, for the driver alone. */
export interface Begun {
  readonly counts: Counters;
  readonly root: RootWork;
  readonly limits: QuestionLimits;
  readonly rootLimits: RootLimits;
  readonly programLimits: ProgramLimits;
  readonly replay: ReplayItem;
  readonly evaluation: ReplayItem;
  readonly basis: BasisItem;
  readonly invocation: InvocationIdentity;
}

/** Exact octets through the first difference; a digest comparison. */
function sameDigest(c: Counters, a: Uint8Array, b: Uint8Array): boolean {
  c.digestComparisons++;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      c.digestOctets += i + 1;
      return false;
    }
  }
  c.digestOctets += a.length;
  return true;
}

/**
 * Steps 1–3 of docs/alg2/4-18-replay-question.md. Host misuse throws TypeError: the meter and the
 * private limits, the expected digest (a Uint8Array of exactly 32 octets by its true extent, copied
 * once), the Replay, evaluation, Basis and root invocation handles in that order, then the context
 * handle and its named record constructor. Then the expected digest against Replay's, Replay's
 * evaluation and Basis addresses and the evaluation's invocation address against the supplied
 * items' sealed digests, in that order, and the two contexts by full type and payload. Returns
 * null on the first mismatch, counted as a negative answer.
 */
export function beginQuestion(
  key: unknown, meter: unknown, requested: unknown, rootLimits: unknown, programLimits: unknown,
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown, context: unknown,
): Begun | null {
  requireCallsKey(key);
  const c = countsOf(meter);
  const limits = loweredQuestion(requested);
  const rl = rootLimits === ROOT_LIMITS ? ROOT_LIMITS : loweredRoot(rootLimits);
  const pl = programLimits === PROGRAM_LIMITS ? PROGRAM_LIMITS : lowered(programLimits);
  const want = extent(expected, "an expected Replay digest");
  if (want.length !== 32) throw new TypeError("an expected Replay digest has exactly 32 octets");
  const digest = new Uint8Array(new Uint8Array(want.buffer, want.offset, 32));
  if (!isReplayItem(replay) || replayItemKind(replay) !== "replay") throw new TypeError("expected a Replay item");
  if (!isReplayItem(evaluation) || replayItemKind(evaluation) !== "evaluation") throw new TypeError("expected an evaluation item");
  if (!isBasis(basis)) throw new TypeError("expected a BasisItem");
  if (!isInvocationIdentity(invocation) || identityKind(invocation) !== "root") throw new TypeError("expected a root InvocationIdentity");
  if (!isValue(context) || !isRecordValue(context)) throw new TypeError("the context is one checked Value of a named record");
  c.checks++;
  const negative = (): null => {
    c.negatives++;
    return null;
  };
  // Step 2: the expected digest, then the three internal links, each against a sealed digest.
  if (!sameDigest(c, digest, replayItemDigest(replay))) return negative();
  if (!sameDigest(c, replayEvaluation(replay), replayItemDigest(evaluation))) return negative();
  if (!sameDigest(c, replayBasis(replay), basisDigest(basis))) return negative();
  if (!sameDigest(c, evaluationInvocation(evaluation), identityDigest(invocation))) return negative();
  // Step 3: the received context, already bounded, against the recipient's, type then payload.
  c.contexts++;
  if (!sameCanonical(evaluationContext(evaluation), context as Value, valueOfMeter(meter as QuestionWork))) return negative();
  return Object.freeze({
    counts: c, root: rootOfMeter(meter as QuestionWork), limits, rootLimits: rl, programLimits: pl,
    replay, evaluation, basis, invocation,
  });
}

// ---------------------------------------------------------------------------------------------
// The check after binding

/**
 * Steps 4–6 of docs/alg2/4-18-replay-question.md on one successful binding: the genuine root
 * against the received root by length and octets; the distinct bound names of that same snapshot
 * against the received revision list, by count, then each name and complete revision in order;
 * then, in wire order, the complete q of each request from its matched column's checked prefix, its
 * index and its whole typed key, each fitted whole against the remaining allowance before it is
 * written. A mismatch is a negative answer; a crossing throws ExecutionLimit; a key outside its
 * index's schemas is a defect (Error). On success the description is sealed.
 */
export function finishQuestion(key: unknown, begun: Begun, bound: BoundRoot, binding: RootBinding, meter: unknown): MatchQuestionResult {
  requireCallsKey(key);
  const c = begun.counts;
  const negative = (): MatchQuestionResult => {
    c.negatives++;
    return NEGATIVE;
  };
  // Step 4: the genuine root against the received one, even when the digests agree.
  if (!compareRootWith(binding, begun.invocation, begun.root)) return negative();

  // Step 5: the distinct bound names of the same snapshot, then the received revision list.
  const ev = begun.evaluation;
  const used = boundColumns(bound.columns.length, bound.slots, bound.changed, () => void c.appearances++);
  c.names += used.length;
  const n = evaluationRevisions(ev);
  c.revisionComparisons++;
  if (used.length !== n) return negative();
  const { names, order } = orderNames(bound.columns, used, (octets) => void (c.nameOctets += octets), (examined) => {
    c.nameComparisons++;
    c.nameCompared += examined;
  });
  const utf8 = new TextEncoder();
  const columns = new Int32Array(n);
  for (let i = 0; i < n; i += 1) {
    const j = used[order[i]!]!;
    const received = evaluationRevision(ev, i);
    const [byName, nameExamined] = compareOctets(names[order[i]!]!, utf8.encode(received.name));
    c.revisionComparisons++;
    c.revisionCompared += nameExamined;
    if (byName !== 0) return negative();
    const [byRevision, revisionExamined] = compareOctets(prefixRevision(bound.columns[j]!.prefix), received.revision);
    c.revisionComparisons++;
    c.revisionCompared += revisionExamined;
    if (byRevision !== 0) return negative();
    columns[i] = j;
  }

  // Step 6: one q per request, in wire order, from its revision position's matched column.
  const qm = requestOfMeter(meter as QuestionWork);
  const m = evaluationRequests(ev);
  const requestRevisions = new Int32Array(m);
  const requestColumns = new Int32Array(m);
  const questions: Request[] = [];
  let room = begun.limits.questions;
  for (let p = 0; p < m; p += 1) {
    const e = evaluationQuestion(ev, p);
    const j = columns[e.revision]!;
    const sized = sizeKeyQuestion(bound.columns[j]!.prefix, e.index, e.key, qm);
    // The 4.16 reader checked each index and key against the same schemas.
    if (sized === null) throw new Error("a recorded key has none of its index's schemas");
    c.questions++;
    if (sized.octets > room) throw new ExecutionLimit(`the recorded questions exceed ${begun.limits.questions} octets`);
    room -= sized.octets;
    c.questionOctets += sized.octets;
    questions.push(sized.build());
    c.built++;
    requestRevisions[p] = e.revision;
    requestColumns[p] = j;
  }
  c.links += n + m;
  c.matches++;
  return Object.freeze({
    ok: true,
    description: constructDescription(Object.freeze({
      replay: begun.replay, evaluation: ev, basis: begun.basis, invocation: begun.invocation, root: binding,
      columns, requestRevisions, requestColumns, questions: Object.freeze(questions),
    })),
  });
}
