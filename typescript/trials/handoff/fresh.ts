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

import type { StrictAnswer } from "../../src/acquire.ts";
import { basisRequest, basisRequests } from "../../src/basis.ts";
import type { Candidates } from "../../src/coverage.ts";
import type { ContextColumn } from "../../src/program.ts";
import { evaluationAuthentication, evaluationAuthentications, replayItemDigest } from "../../src/replay.ts";
import { encodeRequest, makeRequest, type Request } from "../../src/request.ts";
import { encodeObservation, resultBytes, resultDigest } from "../../src/result.ts";
import { replayRecordReplay, runReplay } from "../../src/retain.ts";
import type { RootColumn } from "../../src/root.ts";
import type { Choices } from "./choices.ts";
import {
  argsOf, assignmentsOf, type CheckWork, decider, heldAt, hexOf, type Index, type Items, type Premises, Questions, rosterOf, selectOne, tableOf,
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

export function runFresh(c: Choices, index: Index, questions: Questions, items: Items, premises: Premises, work: CheckWork): Fresh {
  const lookups = work.fresh;
  const selected = selectOne(c, index, premises, lookups);
  if (!selected.ok) return { kind: "not-started", reason: "the program closure does not resolve" };
  // The held answers by (component, exact q), each q rebuilt from T's binding.
  const answers = new Map<string, number>();
  for (let p = 0; p < basisRequests(items.basis); p += 1) {
    const e = basisRequest(items.basis, p);
    const column = c.columns.find((x) => x.name === e.name);
    if (column === undefined) continue; // a name T never bound answers nothing
    const q = makeRequest({
      generation: 2, profile: "preview.1", source: column.source, revision: column.revision, boundary: column.boundary, cutoffs: [], at: null,
      index: e.index, key: e.key,
    });
    if (!q.ok) continue;
    answers.set(Questions.key(e.name, hexOf(encodeRequest(q.request))), p);
    work.answersIndexed += 1;
  }
  // The recorded author proofs by the Ref they name.
  const proofs = new Map<string, Uint8Array[]>();
  for (let a = 0; a < evaluationAuthentications(items.evaluation); a += 1) {
    const x = evaluationAuthentication(items.evaluation, a);
    const k = hexOf(x.ref);
    const list = proofs.get(k) ?? [];
    list.push(x.proof);
    proofs.set(k, list);
    work.proofsIndexed += 1;
  }
  const absent: string[] = [];
  const table: (RootColumn & ContextColumn)[] = tableOf(c).map((col) => ({
    ...col,
    pins: (q: Request) => rosterOf(c, questions.pin(col.name, q, lookups)),
    lookup: (ref: Uint8Array): Candidates | null => {
      const bodies = index.lookup(ref, lookups).map((x) => x.bytes);
      const held = proofs.get(hexOf(ref)) ?? [];
      if (bodies.length === 0) absent.push(hexOf(ref));
      return bodies.length === 0 && held.length === 0 ? null : { bodies, proofs: held };
    },
    answer: (q: Request): StrictAnswer => {
      lookups.questions += 1;
      const p = answers.get(Questions.key(col.name, hexOf(encodeRequest(q))));
      return p === undefined ? { response: null, candidates: [] } : heldAt(items.basis, p, index, lookups);
    },
  }));
  const r = runReplay(selected.selection, argsOf(c, premises.g), ["verdicts"], ["support"], "replay", false, null, table, assignmentsOf(c), [],
    decider(c, c.permissions.fresh), premises.context);
  if (r.record !== null) return { kind: "success", replay: replayItemDigest(replayRecordReplay(r.record)), absent };
  const refusal = encodeObservation(r.outcome.observation);
  const outcome = r.outcome;
  if (outcome.ok) throw new Error("a run without a record is a refusal");
  return {
    kind: "refused", reason: outcome.reason, site: outcome.site.map((s) => [s[0], s[1]] as const), bytes: resultBytes(refusal), digest: resultDigest(refusal), absent,
  };
}
