// Checking whether the recipient authorized the same question as a prior report: spec/alg2/15-replay.md §4 steps 1–2.

import { basisDigest, isBasis, type BasisItem } from "./basis.ts";
import { identityDigest, identityKind, isInvocationIdentity, type InvocationIdentity } from "./invocation.ts";
import {
  evaluationContext, evaluationInvocation, evaluationQuestion, evaluationRequests, evaluationRevision, evaluationRevisions, isReplayItem, replayBasis,
  replayEvaluation, replayItemDigest, replayItemKind, type ReplayItem,
} from "./replay.ts";
import { boundColumns, orderNames } from "./retain.ts";
import { compareRootWith, loweredRoot, type RootBinding, type RootLimits } from "./root.ts";
import { lowered, PROGRAM_LIMITS, type BoundRoot, type ProgramLimits } from "./program.ts";
import { prefixRevision, sizeKeyQuestion, type Request } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { isRecordValue, isValue, type Value } from "../value.ts";
import { sameCanonical } from "./value/row-match.ts";
import { compareOctets, sameOctets, suppliedView } from "./octets.ts";
import { lowerLimits, position } from "./host.ts";

export interface QuestionLimits {
  readonly questions: number;
}

export const QUESTION_LIMITS: QuestionLimits = Object.freeze({ questions: 16_777_216 });

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredQuestion(limits: unknown): QuestionLimits {
  return lowerLimits(QUESTION_LIMITS, limits);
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

/** The recipient's original table position behind revision position i. */
export function questionRevisionColumn(x: ReplayQuestion, i: number): number {
  const s = descriptionOf(x);
  return s.columns[position(i, s.columns.length, "description")]!;
}

export function questionRequest(x: ReplayQuestion, p: number): {
  readonly revision: number; readonly column: number; readonly question: Request;
} {
  const s = descriptionOf(x);
  const k = position(p, s.questions.length, "description");
  return { revision: s.requestRevisions[k]!, column: s.requestColumns[k]!, question: s.questions[k]! };
}

export type MatchQuestionResult =
  | { readonly ok: true; readonly description: ReplayQuestion }
  | { readonly ok: false };

export const NEGATIVE: MatchQuestionResult = Object.freeze({ ok: false });

/** What the checks before binding established, for the driver alone. */
export interface Begun {
  readonly limits: QuestionLimits;
  readonly rootLimits: RootLimits;
  readonly programLimits: ProgramLimits;
  readonly replay: ReplayItem;
  readonly evaluation: ReplayItem;
  readonly basis: BasisItem;
  readonly invocation: InvocationIdentity;
}

export function beginQuestion(
  requested: unknown, rootLimits: unknown, programLimits: unknown,
  expected: unknown, replay: unknown, evaluation: unknown, basis: unknown, invocation: unknown, context: unknown,
): Begun | null {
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
  if (!sameOctets(digest, replayItemDigest(replay))) return null;
  if (!sameOctets(replayEvaluation(replay), replayItemDigest(evaluation))) return null;
  if (!sameOctets(replayBasis(replay), basisDigest(basis))) return null;
  if (!sameOctets(evaluationInvocation(evaluation), identityDigest(invocation))) return null;
  // Step 3: the received context, already bounded, against the recipient's, type then payload.
  if (!sameCanonical(evaluationContext(evaluation), context as Value)) return null;
  return Object.freeze({
    limits, rootLimits: rl, programLimits: pl,
    replay, evaluation, basis, invocation,
  });
}

export function finishQuestion(begun: Begun, bound: BoundRoot, binding: RootBinding): MatchQuestionResult {
  // Step 4: the genuine root against the received one, even when the digests agree.
  if (!compareRootWith(binding, begun.invocation)) return NEGATIVE;

  const ev = begun.evaluation;
  const used = boundColumns(bound.columns.length, bound.slots, bound.changed);
  const n = evaluationRevisions(ev);
  if (used.length !== n) return NEGATIVE;
  const { names, order } = orderNames(bound.columns, used);
  const utf8 = new TextEncoder();
  const columns = new Int32Array(n);
  for (let i = 0; i < n; i += 1) {
    const j = used[order[i]!]!;
    const received = evaluationRevision(ev, i);
    if (compareOctets(names[order[i]!]!, utf8.encode(received.name)) !== 0) return NEGATIVE;
    if (compareOctets(prefixRevision(bound.columns[j]!.prefix), received.revision) !== 0) return NEGATIVE;
    columns[i] = j;
  }

  // Step 6: one q per request, in wire order, from its revision position's matched column.
  const m = evaluationRequests(ev);
  const requestRevisions = new Int32Array(m);
  const requestColumns = new Int32Array(m);
  const questions: Request[] = [];
  let room = begun.limits.questions;
  for (let p = 0; p < m; p += 1) {
    const e = evaluationQuestion(ev, p);
    const j = columns[e.revision]!;
    const sized = sizeKeyQuestion(bound.columns[j]!.prefix, e.index, e.key);
    if (sized === null) throw new Error("a recorded key has none of its index's schemas");
    if (sized.octets > room) throw new ExecutionLimit(`the recorded questions exceed ${begun.limits.questions} octets`);
    room -= sized.octets;
    questions.push(sized.build());
    requestRevisions[p] = e.revision;
    requestColumns[p] = j;
  }
  return Object.freeze({
    ok: true,
    description: constructDescription(Object.freeze({
      replay: begun.replay, evaluation: ev, basis: begun.basis, invocation: begun.invocation, root: binding,
      columns, requestRevisions, requestColumns, questions: Object.freeze(questions),
    })),
  });
}
