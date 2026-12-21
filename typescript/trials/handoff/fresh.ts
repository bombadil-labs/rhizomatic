// A fresh run of the same bound question on the same local evidence (docs/alg2/4-22-check-one.md,
// "What comes from the delivery" item 4). It needs T's separate grant and never follows from a
// failed check. It uses the existing authorized run entry, runReplay, with a new selection, a new
// binding and a new decision walk. Nothing from the check's run is reused.
//
// The routes answer only from fixed local evidence:
// - pins: T's own observation table by (component, exact q); K as sole issuer and J as observer. A
//   question T never pinned gets K with no pin, so its coverage is incomplete.
// - lookup: the delivered bodies at that Ref, all candidates, and the author proofs the evaluation
//   records for that Ref, by their exact bytes. A Ref with neither is a missing result.
// - answer: the Basis entry with this component and this exact q. Each q is rebuilt once from T's
//   binding and the entry's index and key via makeRequest. A position alone never selects it, and
//   one question's held response never fills another's gap.
// The outcome is the run's own: a Replay digest, or the refusal with its 66-octet encoding. A Ref
// asked for whose body the delivery lacks is recorded, so a missing observation is seen failing
// at its actual lookup and not predicted from an inventory.
//
// execute is the shared runner: runFresh gives it One's selection, arguments, decisions and
// context; ./two.ts gives it Two's own. Answers is the recorded answer table: one pass over the
// recorded entries builds it, and each lookup touches one (component, q) key. RouteWork counts
// each route apart (program, pin, answer, coverage and row lookups) and logs the coverage Refs
// actually read. Outside the counters: the answer and proof maps, one key per entry or Ref.

import type { StrictAnswer } from "../../src/acquire.ts";
import { type BasisItem, basisRequest, basisRequests } from "../../src/basis.ts";
import type { Candidates } from "../../src/coverage.ts";
import type { ContextColumn, Decision } from "../../src/program.ts";
import type { Selection } from "../../src/publication.ts";
import { evaluationAuthentication, evaluationAuthentications, replayItemDigest } from "../../src/replay.ts";
import { encodeRequest, makeRequest, type Request } from "../../src/request.ts";
import { encodeObservation, type PortableResult, resultBytes, resultDigest } from "../../src/result.ts";
import { type ReplayRecord, replayRecordReplay, runReplay } from "../../src/retain.ts";
import type { RootColumn } from "../../src/root.ts";
import type { Value } from "../../src/value.ts";
import type { Choices } from "./choices.ts";
import {
  argsOf, assignmentsOf, type CheckWork, decider, heldAt, hexOf, type Index, type Items, type Lookups, type Premises, Questions, rosterOf, rowRefs,
  selectOne, tableOf,
} from "./check.ts";

export type Fresh =
  | { readonly kind: "not-authorized" }
  | { readonly kind: "not-started"; readonly reason: string }
  | { readonly kind: "interrupted"; readonly stop: "limit" | "deferred"; readonly message: string }
  | { readonly kind: "success"; readonly replay: Uint8Array; readonly absent: readonly string[] }
  | {
    readonly kind: "refused"; readonly reason: string; readonly site: readonly (readonly [string, number])[];
    readonly bytes: Uint8Array; readonly digest: Uint8Array; readonly absent: readonly string[];
  };

/** Counts of one fresh execution's routes, apart from the shared Lookups (4.23 work). */
export class RouteWork {
  /** Program lookups: pins resolved for the closure, wherever the bytes came from. */
  programs = 0;
  /** Coverage body lookups by Ref through the routes, found or not. */
  coverage = 0;
  /** Of those, Refs with no delivered body. */
  missing = 0;
  /** Distinct (entry, row Ref) pairs whose bodies were looked up for a strict answer. */
  rows = 0;
  /** Pin questions and answer questions asked by the run. */
  pins = 0;
  answers = 0;
  /** Answer questions with no recorded entry for that component and q. */
  unanswered = 0;
  /** Keys of the answer table touched by those questions: one per question. */
  answerKeys = 0;
  /** Recorded entries indexed by (component, q), and recorded author proofs indexed by Ref. */
  answersIndexed = 0;
  proofsIndexed = 0;
  /** Every coverage Ref looked up, in order, as hex. Instrumentation of actual reads. */
  readonly reads: string[] = [];
}

/**
 * The recorded strict answers by (component name, exact q). One pass over the recorded entries
 * builds it; each lookup touches one key. A q is rebuilt from T's binding of that name and the
 * entry's index and key, so a position alone never selects an answer.
 */
export class Answers {
  readonly #map: Map<string, number>;
  /** Keys touched by lookups: one per lookup. */
  touched = 0;
  private constructor(map: Map<string, number>) {
    this.#map = map;
  }
  /** From [component name, q octets, entry position] rows. A repeated (name, q) keeps no winner: null. */
  static of(rows: Iterable<readonly [string, Uint8Array, number]>): Answers | null {
    const map = new Map<string, number>();
    for (const [name, q, p] of rows) {
      const key = Questions.key(name, hexOf(q));
      if (map.has(key)) return null;
      map.set(key, p);
    }
    return new Answers(map);
  }
  /** The recorded request table of a Basis under T's binding of the column names. */
  static fromBasis(c: Choices, basis: BasisItem, counts: { answersIndexed: number }): Answers | null {
    const rows: [string, Uint8Array, number][] = [];
    for (let p = 0; p < basisRequests(basis); p += 1) {
      const e = basisRequest(basis, p);
      const column = c.columns.find((x) => x.name === e.name);
      if (column === undefined) continue; // a name T never bound answers nothing
      const q = makeRequest({
        generation: 2, profile: "preview.1", source: column.source, revision: column.revision, boundary: column.boundary, cutoffs: [], at: null,
        index: e.index, key: e.key,
      });
      if (!q.ok) continue;
      rows.push([e.name, encodeRequest(q.request), p]);
      counts.answersIndexed += 1;
    }
    return Answers.of(rows);
  }
  /** The entry position recorded for this component and exact q, or undefined. */
  at(name: string, q: Request): number | undefined {
    this.touched += 1;
    return this.#map.get(Questions.key(name, hexOf(encodeRequest(q))));
  }
}

/** What one fresh execution is given: its own selection, arguments, decisions and context. */
export interface Execution {
  readonly selection: Selection;
  readonly args: readonly (readonly [string, Value])[];
  readonly decide: (d: Decision) => boolean;
  readonly context: Value;
}

export type Executed =
  | { readonly kind: "success"; readonly record: ReplayRecord; readonly replay: Uint8Array; readonly absent: readonly string[] }
  | {
    readonly kind: "refused"; readonly reason: string; readonly site: readonly (readonly [string, number])[];
    readonly result: PortableResult; readonly bytes: Uint8Array; readonly digest: Uint8Array; readonly absent: readonly string[];
  };

/**
 * One fresh execution through runReplay on fixed local evidence: T's pins, the delivered bodies,
 * the recorded author proofs and the recorded strict answers, by component and exact q.
 */
export function execute(
  c: Choices, index: Index, questions: Questions, items: Items, run: Execution, lookups: Lookups, counts: { answersIndexed: number; proofsIndexed: number },
  route: RouteWork = new RouteWork(),
): Executed {
  const indexed = counts.answersIndexed;
  const answers = Answers.fromBasis(c, items.basis, counts);
  route.answersIndexed += counts.answersIndexed - indexed;
  // The recorded author proofs by the Ref they name.
  const proofs = new Map<string, Uint8Array[]>();
  for (let a = 0; a < evaluationAuthentications(items.evaluation); a += 1) {
    const x = evaluationAuthentication(items.evaluation, a);
    const k = hexOf(x.ref);
    const list = proofs.get(k) ?? [];
    list.push(x.proof);
    proofs.set(k, list);
    counts.proofsIndexed += 1;
  }
  route.proofsIndexed += evaluationAuthentications(items.evaluation);
  const absent: string[] = [];
  const table: (RootColumn & ContextColumn)[] = tableOf(c).map((col) => ({
    ...col,
    pins: (q: Request) => {
      route.pins += 1;
      return rosterOf(c, questions.pin(col.name, q, lookups));
    },
    lookup: (ref: Uint8Array): Candidates | null => {
      route.coverage += 1;
      route.reads.push(hexOf(ref));
      const bodies = index.lookup(ref, lookups).map((x) => x.bytes);
      const held = proofs.get(hexOf(ref)) ?? [];
      if (bodies.length === 0) {
        absent.push(hexOf(ref));
        route.missing += 1;
      }
      return bodies.length === 0 && held.length === 0 ? null : { bodies, proofs: held };
    },
    answer: (q: Request): StrictAnswer => {
      lookups.questions += 1;
      route.answers += 1;
      const before = answers?.touched ?? 0;
      const p = answers?.at(col.name, q);
      route.answerKeys += (answers?.touched ?? 0) - before;
      if (p === undefined) {
        route.unanswered += 1;
        return { response: null, candidates: [] };
      }
      const held = heldAt(items.basis, p, index, lookups);
      route.rows += distinctRows(items.basis, p);
      return held;
    },
  }));
  const r = runReplay(run.selection, run.args, ["verdicts"], ["support"], "replay", false, null, table, assignmentsOf(c), [], run.decide, run.context);
  if (r.record !== null) return { kind: "success", record: r.record, replay: replayItemDigest(replayRecordReplay(r.record)), absent };
  const outcome = r.outcome;
  if (outcome.ok) throw new Error("a run without a record is a refusal");
  const refusal = encodeObservation(outcome.observation);
  return {
    kind: "refused", reason: outcome.reason, site: outcome.site.map((s) => [s[0], s[1]] as const), result: refusal, bytes: resultBytes(refusal),
    digest: resultDigest(refusal), absent,
  };
}

/** The number of distinct row Refs of Basis entry p, as heldAt looks them up. */
function distinctRows(basis: BasisItem, p: number): number {
  const e = basisRequest(basis, p);
  return e.response.form !== "rows" ? 0 : new Set(rowRefs(e.response.rows).map(hexOf)).size;
}

export function runFresh(c: Choices, index: Index, questions: Questions, items: Items, premises: Premises, work: CheckWork): Fresh {
  const lookups = work.fresh;
  const selected = selectOne(c, index, premises, lookups);
  if (!selected.ok) return { kind: "not-started", reason: "the program closure does not resolve" };
  const r = execute(c, index, questions, items,
    { selection: selected.selection, args: argsOf(c, premises.g), decide: decider(c, c.permissions.fresh), context: premises.context }, lookups, work);
  if (r.kind === "success") return { kind: "success", replay: r.replay, absent: r.absent };
  return { kind: "refused", reason: r.reason, site: r.site, bytes: r.bytes, digest: r.digest, absent: r.absent };
}
