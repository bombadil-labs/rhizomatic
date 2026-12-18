// Helpers for slice 4.18 (docs/alg2/4-18-replay-question.md): decode the four claimed items with
// their own readers, run the check on the recipient's own inputs with every route closed, and
// compare a match with an expectation derived by hand. The expected roots, evaluations, Replay items
// and every q come from the hand encoders of ./invocation-fixture.ts, ./replay-fixture.ts and
// ./hand.ts (qHex), from the coordinates each test supplies, never from the witness.

import assert from "node:assert/strict";
import { decodeBasis, type BasisItem } from "../src/basis.ts";
import { decodeInvocation, type InvocationIdentity } from "../src/invocation.ts";
import { decodeReplayItem, type ReplayItem } from "../src/replay.ts";
import { encodeRequest } from "../src/request.ts";
import { rootBindingBytes } from "../src/root.ts";
import {
  isReplayQuestion, matchReplayQuestion, questionBasis, questionEvaluation, questionInvocation, questionReplay, questionRequest, questionRequests,
  questionRevisionColumn, questionRevisions, questionRoot, QuestionWork, type MatchQuestionResult, type ReplayQuestion,
} from "../src/question.ts";
import { matchQuestionFor } from "../src/internal/calls.ts";
import { QUESTION_LIMITS, type QuestionLimits } from "../src/internal/question.ts";
import { ROOT_LIMITS, type RootLimits } from "../src/internal/root.ts";
import { PROGRAM_LIMITS, type ProgramLimits } from "../src/internal/program.ts";
import type { Decision } from "../src/program.ts";
import type { Value } from "../src/value.ts";
import { ar, bs, clean, hex, sha, tx, unhex } from "./hand.ts";
import { replayHex } from "./replay-fixture.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";
import { emptyContext, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { basisBytes } from "../src/basis.ts";
import { rootHex, R_ARG, type Component, type RootSpec } from "./invocation-fixture.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_LABELS, RELAY_PIN, selectionOf } from "./root-fixture.ts";

export { valueOf };

// ---------------------------------------------------------------------------------------------
// The claimed items

/** One claimed report as hex items; the expected digest is the Replay's own unless given. */
export interface Claim {
  readonly replay: string;
  readonly evaluation: string;
  readonly basis: string;
  readonly invocation: string;
  readonly expected?: string;
}
export interface Items {
  readonly expected: Uint8Array;
  readonly replay: ReplayItem;
  readonly evaluation: ReplayItem;
  readonly basis: BasisItem;
  readonly invocation: InvocationIdentity;
}
const memo = new Map<string, unknown>();
function once<T>(k: string, f: () => T): T {
  if (!memo.has(k)) memo.set(k, f());
  return memo.get(k) as T;
}
export const replayItem = (h: string): ReplayItem => once(`r${h}`, () => {
  const d = decodeReplayItem("replay", unhex(clean(h)));
  assert.ok(d.ok, "a claimed Replay decodes");
  return d.item;
});
export const evaluationItem = (h: string): ReplayItem => once(`e${h}`, () => {
  const d = decodeReplayItem("evaluation", unhex(clean(h)));
  assert.ok(d.ok, `a claimed evaluation decodes: ${d.ok ? "" : d.reason}`);
  return d.item;
});
export const basisItem = (h: string): BasisItem => once(`b${h}`, () => {
  const d = decodeBasis(unhex(clean(h)));
  assert.ok(d.ok, "a claimed Basis decodes");
  return d.basis;
});
export const rootItem = (h: string): InvocationIdentity => once(`i${h}`, () => {
  const d = decodeInvocation("root", unhex(clean(h)));
  assert.ok(d.ok, "a claimed root decodes");
  return d.identity;
});
export function itemsOf(c: Claim): Items {
  return {
    expected: unhex(c.expected ?? sha(clean(c.replay))), replay: replayItem(c.replay), evaluation: evaluationItem(c.evaluation),
    basis: basisItem(c.basis), invocation: rootItem(c.invocation),
  };
}
/** A self-consistent claim: the Replay names the evaluation's and the Basis's digests. */
export const claimOf = (evaluation: string, basis: string, invocation: string): Claim =>
  ({ replay: replayHex(sha(clean(evaluation)), sha(clean(basis))), evaluation: clean(evaluation), basis: clean(basis), invocation: clean(invocation) });

// ---------------------------------------------------------------------------------------------
// The recipient's inputs and one check

export interface Recipient extends Omit<RetainInputs, "level"> {
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export interface Asked {
  readonly r: MatchQuestionResult;
  readonly seen: Decision[];
  readonly log: unknown[];
  readonly meter: QuestionWork;
}
/** Routes are closed: any call to a route of the recipient's table throws and fails the test. */
const closedLog = (): unknown[] => {
  const log: unknown[] = [];
  Object.defineProperty(log, "push", { value: () => { throw new Error("a route was called during the check"); } });
  return log;
};
/**
 * One check. With private limits it goes through the driver; otherwise through the public entry.
 * The decision function records each decision before answering.
 */
export function ask(items: Items, o: Recipient, x: {
  readonly meter?: QuestionWork; readonly limits?: Partial<QuestionLimits>; readonly rootLimits?: RootLimits; readonly programLimits?: ProgramLimits;
  readonly context?: Value;
} = {}): Asked {
  const seen: Decision[] = [];
  const log = closedLog();
  const meter = x.meter ?? new QuestionWork();
  const decide = (d: Decision) => {
    seen.push(d);
    return o.decide === undefined ? true : o.decide(d);
  };
  const context = x.context ?? (o.context === undefined ? emptyContext() : o.context());
  const table = o.table(log);
  const level = o.level ?? "replay";
  const r = x.limits !== undefined || x.rootLimits !== undefined || x.programLimits !== undefined
    ? matchQuestionFor(items.expected, items.replay, items.evaluation, items.basis, items.invocation, o.selection(), o.args(), o.answers,
      o.candidates ?? [], level, o.batch ?? false, o.clock ?? null, table, o.assignments ?? [], o.restrictions ?? [], decide, context, meter,
      { ...QUESTION_LIMITS, ...x.limits }, x.rootLimits ?? ROOT_LIMITS, x.programLimits ?? PROGRAM_LIMITS)
    : matchReplayQuestion(items.expected, items.replay, items.evaluation, items.basis, items.invocation, o.selection(), o.args() as never,
      o.answers, o.candidates ?? [], level, o.batch ?? false, o.clock ?? null, table as never, (o.assignments ?? []) as never,
      (o.restrictions ?? []) as never, decide, context, meter);
  return { r, seen, log, meter };
}

/** A hand expectation of one match: the table column behind each revision and each request's revision position and q. */
export interface Expectation {
  readonly columns: readonly number[];
  readonly requests: readonly { readonly revision: number; readonly q: string }[];
}
/** Every inspection of a match against the hand expectation. Returns the description. */
export function checkMatch(a: Asked, items: Items, claim: Claim, x: Expectation): ReplayQuestion {
  assert.ok(a.r.ok, "a match");
  const d = a.r.description;
  assert.ok(isReplayQuestion(d));
  assert.equal(questionReplay(d), items.replay);
  assert.equal(questionEvaluation(d), items.evaluation);
  assert.equal(questionBasis(d), items.basis);
  assert.equal(questionInvocation(d), items.invocation);
  assert.equal(hex(rootBindingBytes(questionRoot(d))), clean(claim.invocation), "the reconstructed root is the received one");
  assert.equal(questionRevisions(d), x.columns.length);
  assert.deepEqual(Array.from({ length: x.columns.length }, (_, i) => questionRevisionColumn(d, i)), x.columns);
  assert.equal(questionRequests(d), x.requests.length);
  x.requests.forEach((e, p) => {
    const got = questionRequest(d, p);
    assert.deepEqual([got.revision, got.column], [e.revision, x.columns[e.revision]], `request ${p}`);
    assert.equal(hex(encodeRequest(got.question)), clean(e.q), `q of request ${p}`);
  });
  assert.deepEqual(a.log, []);
  return d;
}
/** The q hex of every request of a match, in wire order. */
export const questionsOf = (d: ReplayQuestion) => Array.from({ length: questionRequests(d) }, (_, p) => hex(encodeRequest(questionRequest(d, p).question)));

// ---------------------------------------------------------------------------------------------
// Relay (invocations §§14–15, replay §§10 and 12–13) by hand

/** The reviewed field of replay §3: type [15,[3,0]], payload (text/plain declaration, true). */
export const reviewed = (text = "verified publication authorship") =>
  ar(ar("0e", ar(ar(tx("reviewed"), ar("0f", ar("03", "00"))))), ar(ar(ar(tx("text/plain"), bs(Buffer.from(text, "ascii").toString("hex"))), "f5")));
export const Z_ARG = (b: boolean) => `8200${b ? "f5" : "f4"}`;
export type Cut = readonly [op: number, time: bigint, includeUntimed: boolean];
export interface RelayChoice {
  readonly digits?: readonly number[];
  readonly batch?: boolean;
  readonly z?: boolean;
  readonly parent: 0 | 1;
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  readonly bCutoffs?: readonly Cut[];
  readonly authority?: string;
  readonly choice?: string;
}
const DIGITS = [1, 2, 0, 0] as const;
const comp = (name: string, boundary: string, cutoffs: readonly Cut[], c: RelayChoice): Component =>
  [name, "53", boundary, cutoffs, [c.authority ?? "54", c.choice ?? "07"]];
/** Relay's root by hand: A and B in the slot, C narrowing the chosen parent at call path [1]. */
export function relayRoot(c: RelayChoice): string {
  const d = c.digits ?? DIGITS;
  const spec: RootSpec = {
    pin: RELAY_PIN, publications: [[[0], K_FILTER_REF]], args: [Z_ARG(c.z ?? false), R_ARG],
    outputs: d.flatMap((x, k) => (x === 1 ? [k] : [])), candidates: d.flatMap((x, k) => (x === 2 ? [k] : [])),
    level: c.level ?? "replay", at: 0, batch: c.batch ?? false,
    slots: [[comp("A", "01", [], c), comp("B", "02", c.bCutoffs ?? [], c)]],
    restrictions: [[[1], 0, [[c.parent, "C", "03", [[1, -1, false]]]]]],
  };
  return rootHex(spec);
}
export const RELAY_SELECTION = () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]);
/** The recipient's Relay inputs: revisions of A and B, C at its parent's, an unbound D, optionally reversed. */
export function relayRecipient(c: RelayChoice & {
  readonly a: string; readonly b: string; readonly c?: string; readonly context?: string | undefined; readonly reversed?: boolean;
  readonly d?: boolean; readonly decide?: ((d: Decision) => boolean | undefined) | undefined;
}): Recipient {
  const digits = c.digits ?? DIGITS;
  const t = { authority: c.authority ?? "54", choice: c.choice ?? "07" };
  const columns = [
    col({ name: "A", source: "53", revision: c.a, boundary: "01", ...t }),
    col({ name: "B", source: "53", revision: c.b, boundary: "02", cutoffs: c.bCutoffs ?? [], ...t }),
    col({ name: "C", source: "53", revision: c.c ?? (c.parent === 0 ? c.a : c.b), boundary: "03", cutoffs: [[1, -1n, false]], ...t }),
    ...(c.d === false ? [] : [col({ name: "D", source: "53", revision: "11", boundary: "04", ...t })]),
  ];
  const width = columns.length;
  const pos = (j: number) => (c.reversed === true ? width - 1 - j : j);
  return {
    selection: RELAY_SELECTION,
    args: () => [["z", pairValue(Z_ARG(c.z ?? false))], ["r", pairValue(R_ARG)]],
    answers: digits.flatMap((x, k) => (x === 1 ? [RELAY_LABELS[k]!] : [])),
    candidates: digits.flatMap((x, k) => (x === 2 ? [RELAY_LABELS[k]!] : [])),
    level: c.level ?? "replay", batch: c.batch ?? false, clock: 0n,
    table: () => (c.reversed === true ? [...columns].reverse() : columns),
    assignments: [["s", [pos(0), [pos(1), pos(0)]]]], restrictions: [[[1], 0, [[c.parent, pos(2)]]]],
    ...(c.decide === undefined ? {} : { decide: c.decide }), context: () => valueOf(c.context ?? EMPTY_RECORD),
  };
}
export { EMPTY_RECORD as EMPTY };

/**
 * The 194-octet Relay Basis of Basis §9 (the call idle), from the 4.17 producer, accepted only at its
 * published length and digest. It serves every Relay claim: the check never inspects it beyond its identity.
 */
export const relayBasis = (): string => once("relayBasis", () => {
  const never = () => {
    throw new Error("Relay makes no request");
  };
  const o = relayRecipient({ parent: 0, a: "11", b: "11" });
  const p = retain({
    selection: o.selection, args: o.args, answers: o.answers, candidates: o.candidates!, clock: 0n, assignments: o.assignments!,
    restrictions: o.restrictions!, table: (log) => o.table(log).map((c) => ({ ...(c as object), pins: never, lookup: never, answer: never })),
  });
  const b = hex(basisBytes(p.r.basis!));
  assert.deepEqual([b.length / 2, sha(b)], [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"]);
  return b;
});

/** Run the check with fresh limits and return whether it matched. */
export const matched = (a: Asked) => a.r.ok;
export { emptyContext, matchReplayQuestion, QuestionWork };
