// Checking whether the recipient authorized the same question as a prior report: spec/alg2/15-replay.md §4 steps 1–2.

import { basisDigest, isBasis, type BasisItem } from "./basis.ts";
import { identityDigest, identityKind, isInvocationIdentity, type InvocationIdentity } from "./invocation.ts";
import {
  evaluationContext, evaluationInvocation, evaluationQuestion, evaluationRequests, evaluationRevision, evaluationRevisions, isReplayItem, replayBasis,
  replayEvaluation, replayItemDigest, replayItemKind, type ReplayItem,
} from "./replay.ts";
import { boundColumns, orderNames } from "./retain.ts";
import { compareRootWith, loweredRoot, RootWork, type RootBinding, type RootLimits } from "./root.ts";
import { lowered, PROGRAM_LIMITS, type BoundRoot, type ProgramLimits } from "./program.ts";
import { prefixRevision, RequestWork, sizeKeyQuestion, type Request } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { isRecordValue, isValue, ValueWork, type Value } from "../value.ts";
import { sameCanonical } from "./value/row-match.ts";
import { compareOctets, sameOctets, suppliedView } from "./octets.ts";
import { exposeCounts } from "./counts.ts";
import { lowerLimits, position } from "./host.ts";

export interface QuestionLimits {
  readonly questions: number;
}

export const QUESTION_LIMITS: QuestionLimits = Object.freeze({ questions: 16_777_216 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredQuestion(limits: unknown): QuestionLimits {
  return lowerLimits(QUESTION_LIMITS, limits);
}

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
export interface QuestionWork extends Readonly<Counters> {}
let countsOf: (meter: unknown) => Counters;
let rootOfMeter: (meter: QuestionWork) => RootWork;
let valueOfMeter: (meter: QuestionWork) => ValueWork;
let requestOfMeter: (meter: QuestionWork) => RequestWork;

export class QuestionWork {
  readonly #counts = counters();
  readonly #root = new RootWork();
  readonly #value = new ValueWork();
  readonly #request = new RequestWork();

  static {
    exposeCounts(QuestionWork, counters(), (m: QuestionWork) => m.#counts);
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a QuestionWork");
      return (meter as QuestionWork).#counts;
    };
    rootOfMeter = (meter) => meter.#root;
    valueOfMeter = (meter) => meter.#value;
    requestOfMeter = (meter) => meter.#request;
  }

  get root() { return this.#root; }
  get value() { return this.#value; }
  get request() { return this.#request; }

  toJSON() {
    return { ...this.#counts };
  }
}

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

export function isReplayQuestion(x: unknown): x is ReplayQuestion { return openDescription(x) !== null; }
export function questionReplay(x: ReplayQuestion): ReplayItem { return descriptionOf(x).replay; }
export function questionEvaluation(x: ReplayQuestion): ReplayItem { return descriptionOf(x).evaluation; }
export function questionBasis(x: ReplayQuestion): BasisItem { return descriptionOf(x).basis; }
export function questionInvocation(x: ReplayQuestion): InvocationIdentity { return descriptionOf(x).invocation; }
export function questionRoot(x: ReplayQuestion): RootBinding { return descriptionOf(x).root; }
/** The number of revisions and of requests, equal to the evaluation's. */
export function questionRevisions(x: ReplayQuestion): number { return descriptionOf(x).columns.length; }
export function questionRequests(x: ReplayQuestion): number { return descriptionOf(x).questions.length; }

/** The recipient's original table position behind revision position i. One position examined. */
export function questionRevisionColumn(x: ReplayQuestion, i: number, meter: QuestionWork = new QuestionWork()): number {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const j = s.columns[position(i, s.columns.length, "description")]!;
  c.lookups++;
  c.positions++;
  return j;
}

export function questionRequest(x: ReplayQuestion, p: number, meter: QuestionWork = new QuestionWork()): {
  readonly revision: number; readonly column: number; readonly question: Request;
} {
  const c = countsOf(meter);
  const s = descriptionOf(x);
  const k = position(p, s.questions.length, "description");
  c.lookups++;
  c.positions++;
  return { revision: s.requestRevisions[k]!, column: s.requestColumns[k]!, question: s.questions[k]! };
}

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
  const [same, examined] = sameOctets(a, b);
  c.digestOctets += examined;
  return same;
}

export function beginQuestion(
  meter: unknown, requested: unknown, rootLimits: unknown, programLimits: unknown,
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown, context: unknown,
): Begun | null {
  const c = countsOf(meter);
  const limits = loweredQuestion(requested);
  const rl = loweredRoot(rootLimits);
  const pl = programLimits === PROGRAM_LIMITS ? PROGRAM_LIMITS : lowered(programLimits);
  const want = suppliedView(expected, "an expected Replay digest");
  if (want.length !== 32) throw new TypeError("an expected Replay digest has exactly 32 octets");
  const digest = new Uint8Array(want);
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

export function finishQuestion(begun: Begun, bound: BoundRoot, binding: RootBinding, meter: unknown): MatchQuestionResult {
  const c = begun.counts;
  const negative = (): MatchQuestionResult => {
    c.negatives++;
    return NEGATIVE;
  };
  // Step 4: the genuine root against the received one, even when the digests agree.
  if (!compareRootWith(binding, begun.invocation, begun.root)) return negative();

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
