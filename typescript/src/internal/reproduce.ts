// Reproducing a prior report from recipient choices: spec/alg2/15-replay.md §4.

import { encodeRequest, type Request } from "../request.ts";
import { registerGate } from "./acquire.ts";
import type { Candidates } from "./coverage.ts";
import { LISTED_LIMITS, listedEvidence, loweredListed, type ListedLimits } from "./listed.ts";
import { lowered, PROGRAM_LIMITS, type ProgramLimits } from "./program.ts";
import { loweredProduce, type ProduceLimits } from "./produce.ts";
import { loweredQuestion, QUESTION_LIMITS, questionEvaluation, questionRequest, type QuestionLimits, type ReplayQuestion } from "./question.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests, REPLAY_LIMITS } from "./replay.ts";
import { BASIS_LIMITS } from "./basis.ts";
import { loweredRetain, type RetainLimits } from "./retain.ts";
import { loweredRoot, ROOT_LIMITS, type RootLimits } from "./root.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "./sequence.ts";
import { sequenceBounds } from "./decisions.ts";
import { latin1 } from "./octets.ts";

export interface VerifyLimits {
  readonly question: QuestionLimits;
  readonly listed: ListedLimits;
  readonly root: RootLimits;
  readonly program: ProgramLimits;
  readonly sequence: SequenceLimits;
  readonly basis: ProduceLimits;
  readonly retained: RetainLimits;
}

/** The defaults, read at call time: the modules that supply them can load in any order. */
export function verifyDefaults(): VerifyLimits {
  return Object.freeze({
    question: QUESTION_LIMITS, listed: LISTED_LIMITS, root: ROOT_LIMITS, program: PROGRAM_LIMITS, sequence: DEFAULT_SEQUENCE_LIMITS,
    basis: BASIS_LIMITS, retained: REPLAY_LIMITS,
  });
}

/** Every stage's limits, each checked by its own lowering rule (TypeError). Absent stages keep their defaults. For tests. */
export function loweredVerify(limits: unknown): VerifyLimits {
  const d = verifyDefaults();
  if (limits === undefined) return d;
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const x = limits as Partial<Record<keyof VerifyLimits, unknown>>;
  const limit = (k: keyof VerifyLimits) => {
    const value = x[k];
    return value === undefined ? d[k] : value;
  };
  const question = loweredQuestion(limit("question"));
  const listed = loweredListed(limit("listed"));
  const root = loweredRoot(limit("root"));
  const program = lowered(limit("program"));
  const requested = x.sequence;
  let sequence = d.sequence;
  if (requested !== undefined) {
    if (typeof requested !== "object" || requested === null) throw new TypeError("limits must be an object");
    // Keep the checked values across binding and evidence callbacks, never their live source.
    const { joint, ...rest } = sequenceBounds(requested as SequenceLimits);
    sequence = Object.freeze({ ...rest, joint: Object.freeze(joint) });
  }
  const basis = loweredProduce(limit("basis"));
  const retained = loweredRetain(limit("retained"));
  return Object.freeze({ question, listed, root, program, sequence, basis, retained });
}

export type Answer = (position: number) => unknown;

/** The private supply of one check: one frozen route object per table column, and the final count. */
export interface Supply {
  readonly objects: readonly object[];
  /** Whether the run used every listed position. */
  readonly complete: () => boolean;
}

/** Indexes listed entries by (column, q) and distributes each body's k author proofs across d occurrences:
 * max(1, k - d + 1) on first lookup, then one unused proof per later lookup. */
export function prepareSupply(
  description: ReplayQuestion, listed: unknown, width: number, answer: Answer, stop: object,
): Supply {
  const evidence = listedEvidence(listed);
  const ev = questionEvaluation(description);
  const m = evaluationRequests(ev);

  // The listed entries, keyed by recipient column and complete q bytes. One q per (column, q).
  const index: (Map<string, number> | undefined)[] = new Array(width);
  const strict = new Uint8Array(m);
  for (let p = 0; p < m; p += 1) {
    const { column, question } = questionRequest(description, p);
    const bytes = encodeRequest(question);
    let at = index[column];
    if (at === undefined) {
      at = new Map();
      index[column] = at;
    }
    const k = latin1(bytes);
    if (at.has(k)) throw new Error("a complete q identifies one listed entry in its column");
    at.set(k, p);
    strict[p] = evaluationRequest(ev, p).strict ? 1 : 0;
  }

  // The recorded proofs in wire order, once each; the reached bodies by exact Ref.
  const n = evaluationAuthentications(ev);
  const proofs: Uint8Array[] = [];
  for (let a = 0; a < n; a += 1) proofs.push(evaluationAuthentication(ev, a).proof);
  const bodyOf = new Map<string, number>();
  evidence.bodies.forEach((b, i) => bodyOf.set(latin1(b.ref), i));
  const lookedUp = new Int32Array(evidence.bodies.length);
  const delivered = new Int32Array(evidence.bodies.length);

  const matched = new Uint8Array(m);
  const answered = new Uint8Array(m);
  const stricted = new Uint8Array(m);
  const pinned = new Map<Request, number>();
  let used = 0;

  const roster = (p: number) => {
    const e = evidence.entries[p]!;
    const out: { readonly issuer: Uint8Array; readonly pin: { readonly observer: Uint8Array; readonly observation: Uint8Array } }[] = [];
    for (let i = 0; i < e.count; i += 1) {
      const x = evidence.issuers[e.first + i]!;
      out.push(Object.freeze({ issuer: x.issuer, pin: Object.freeze({ observer: x.observer, observation: evidence.bodies[x.observation]!.ref }) }));
    }
    return Object.freeze(out);
  };

  const lookup = (ref: Uint8Array): Candidates | null => {
    const b = bodyOf.get(latin1(ref));
    if (b === undefined) return null;
    const body = evidence.bodies[b]!;
    const k = body.authentications.length;
    const d = body.occurrences.length / 3;
    const out: Uint8Array[] = [];
    if (lookedUp[b] === 0) {
      const first = Math.min(k, Math.max(1, k - d + 1));
      for (let i = 0; i < first; i += 1) out.push(proofs[body.authentications[i]!]!);
      delivered[b] = first;
    } else if (delivered[b]! < k) {
      out.push(proofs[body.authentications[delivered[b]!]!]!);
      delivered[b] = delivered[b]! + 1;
    } else {
      out.push(proofs[body.authentications[0]!]!);
    }
    lookedUp[b] = lookedUp[b]! + 1;
    return Object.freeze({ bodies: Object.freeze([body.bytes]), proofs: Object.freeze(out) });
  };

  const objects: object[] = [];
  for (let j = 0; j < width; j += 1) {
    const at = index[j];
    const pins = (q: Request) => {
      const bytes = encodeRequest(q);
      const p = at === undefined ? undefined : at.get(latin1(bytes));
      if (p === undefined) throw stop;
      // The runner asks for pins once per distinct (column, q).
      if (matched[p] === 1) throw new Error("a listed entry is pinned once");
      matched[p] = 1;
      used += 1;
      pinned.set(q, p);
      return roster(p);
    };
    const gate = (q: Request) => {
      const p = pinned.get(q);
      if (p === undefined) throw new Error("a strict use follows its pins");
      if (stricted[p] === 1) throw new Error("an entry has one first strict use");
      if (strict[p] !== 1) throw stop;
      stricted[p] = 1;
    };
    const ask = (q: Request) => {
      const p = pinned.get(q);
      if (p === undefined) throw new Error("an answer follows its pins");
      if (stricted[p] !== 1) throw new Error("an answer follows its gate");
      if (answered[p] === 1) throw new Error("an entry is answered once");
      answered[p] = 1;
      const f = answer;
      return f(p);
    };
    const object = Object.freeze({ pins, lookup, answer: ask });
    registerGate(object, gate);
    objects.push(object);
  }
  // After success: every listed position used, and each flag exactly as the run used it.
  const complete = () => {
    if (used !== m) return false;
    for (let p = 0; p < m; p += 1) {
      if (strict[p] !== stricted[p]) return false;
    }
    return true;
  };
  return Object.freeze({ objects: Object.freeze(objects), complete });
}
