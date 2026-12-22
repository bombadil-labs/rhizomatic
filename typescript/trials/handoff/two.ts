// Runs Two (requiring two surviving mappings) at Withdraw under its own pin and grant.

import { basisBytes, decodeBasis, projectBasis } from "../../src/basis.ts";
import { decodeInvocation, invocationPin, invocationPublications } from "../../src/invocation.ts";
import { type PortableResult } from "../../src/result.ts";
import { type SelectResult, selectionGraph, selectPublications } from "../../src/publication.ts";
import { verifyReplay } from "../../src/reproduce.ts";
import type { Request } from "../../src/request.ts";
import { decodeReplayItem, replayItemBytes } from "../../src/replay.ts";
import { replayRecordBasis, replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../../src/retain.ts";
import { rootBindingBytes } from "../../src/root.ts";
import type { Value } from "../../src/value.ts";
import { type Choices, KEY_J, type TwoChoices } from "./choices.ts";
import {
  type Admitted, argsOf, assignmentsOf, checkRoster, type Context, decider, heldAt, hexOf, type Index, interruption, type Items, Lookups, made,
  resolveItems, rosterOf, sameBytes, sha256, tableOf,
} from "./check.ts";
import { explain, type Explanation } from "./explain.ts";
import { execute, type Execution, RouteWork } from "./fresh.ts";

export class TwoWork {
  readonly lookups = new Lookups();
  readonly route = new RouteWork();
  readonly explain = new Lookups();
  answersIndexed = 0;
  proofsIndexed = 0;
}

/** The four new items, as encoded bytes and as decoded handles. */
export interface TwoItems {
  readonly bytes: { readonly root: Uint8Array; readonly basis: Uint8Array; readonly evaluation: Uint8Array; readonly replay: Uint8Array };
  readonly items: Items;
}

export type TwoStage = "mapper" | "roster" | "program" | "items";

export type TwoOutcome =
  | { readonly kind: "not-authorized" }
  | { readonly kind: "not-started"; readonly stage: TwoStage; readonly reason: string }
  | { readonly kind: "interrupted"; readonly stop: "limit" | "deferred"; readonly message: string }
  | {
    readonly kind: "refused"; readonly phase: "selection" | "run"; readonly reason: string; readonly site: readonly (readonly [string, number])[];
    /** The portable refusal of a run; a closure refusal has no observation. */
    readonly result: PortableResult | null; readonly absent: readonly string[];
  }
  | {
    readonly kind: "success"; readonly replay: Uint8Array; readonly items: TwoItems; readonly actualPin: Uint8Array;
    readonly candidates: PortableResult; readonly explanation: Explanation; readonly absent: readonly string[];
  };

const CONTEXT_TYPE = {
  kind: "record",
  fields: [["roster", { kind: "bytes" }], ["rosterProof", { kind: "bytes" }], ["terms", { kind: "bytes" }]],
} as const;

/** Two's three-field context of replay §11: the roster, its proof and Two's terms. */
export function twoContext(t: TwoChoices, ctx: Context): Value {
  return made(CONTEXT_TYPE, [
    ["roster", { kind: "bytes", media: "application/cbor", contents: ctx.roster }],
    ["rosterProof", { kind: "bytes", media: "application/cbor", contents: ctx.rosterProof }],
    ["terms", { kind: "bytes", media: "text/plain", contents: t.terms }],
  ]);
}

/** The four items of a success, read back from their encoded bytes. */
function readBack(bytes: TwoItems["bytes"]): Items {
  const root = decodeInvocation("root", bytes.root);
  const basis = decodeBasis(bytes.basis);
  const evaluation = decodeReplayItem("evaluation", bytes.evaluation);
  const replay = decodeReplayItem("replay", bytes.replay);
  if (!root.ok || !basis.ok || !evaluation.ok || !replay.ok) throw new Error("a new item does not decode");
  return { invocation: root.identity, basis: basis.basis, evaluation: evaluation.item, replay: replay.item };
}

/** Two's closure: Two from its own bytes, its import from the delivery at T's import pin, no publication. */
export function selectTwo(t: TwoChoices, index: Index, program: Uint8Array, work: TwoWork): SelectResult {
  const lookup = (pin: Uint8Array): readonly Uint8Array[] => {
    work.route.programs += 1;
    if (sameBytes(pin, t.program.digest)) return [program];
    if (sameBytes(pin, t.importPin)) return index.lookup(pin, work.lookups).map((x) => x.bytes);
    return [];
  };
  return selectPublications(t.program.digest, lookup, []);
}

export function verifyItems(admitted: Admitted, c: Choices, expected: Uint8Array, items: Items, run: Execution, lookups: Lookups = new Lookups()): boolean {
  const table = tableOf(c);
  return verifyReplay(
    expected, items.replay, items.evaluation, items.basis, items.invocation, run.selection, run.args, ["verdicts"], ["support"], "replay", false, null,
    table, assignmentsOf(c), [], run.decide, run.context,
    (column: number, q: Request) => {
      const pin = admitted.questions.pin(table[column]!.name, q, lookups);
      return pin === undefined ? null : rosterOf(c, pin);
    },
    (ref: Uint8Array) => {
      const hit = admitted.index.lookup(ref, lookups);
      return hit.length === 0 ? null : hit.map((x) => x.bytes);
    },
    (position: number) => heldAt(items.basis, position, admitted.index, lookups),
  ).ok;
}

export function runTwo(admitted: Admitted, ctx: Context, c: Choices, t: TwoChoices, program: Uint8Array, work: TwoWork): TwoOutcome {
  if (!t.grant) return { kind: "not-authorized" };
  const stop = (stage: TwoStage, reason: string): TwoOutcome => ({ kind: "not-started", stage, reason });
  if (hexOf(c.mapper) !== KEY_J) return stop("mapper", "T's mapper differs from the one required by Two");
  const roster = checkRoster(c, ctx.roster, ctx.rosterProof);
  if (!roster.ok) return stop("roster", roster.reason);
  if (program.length !== t.program.octets || !sameBytes(sha256(program), t.program.digest)) return stop("program", "the supplied Two is not the program T chose");
  try {
    const { index, questions } = admitted;
    const offered = resolveItems(c, index, work.lookups);
    if (!offered.ok) return stop("items", `the offered request table is not available (${offered.reason})`);
    const selected = selectTwo(t, index, program, work);
    if (!selected.ok) {
      const site = "site" in selected ? selected.site.map((s) => [s[0], Number(s[1])] as const) : [];
      return { kind: "refused", phase: "selection", reason: selected.reason, site, result: null, absent: [] };
    }
    const r = execute(c, index, questions, offered.items,
      { selection: selected.selection, args: argsOf(c, roster.g), decide: decider(t.decisions, t.grant, t.disclose), context: twoContext(t, ctx) },
      work.lookups, work, work.route);
    if (r.kind === "refused") return { kind: "refused", phase: "run", reason: r.reason, site: r.site, result: r.result, absent: r.absent };
    const bytes = {
      root: rootBindingBytes(replayRecordRoot(r.record)),
      basis: basisBytes(replayRecordBasis(r.record)),
      evaluation: replayItemBytes(replayRecordEvaluation(r.record)),
      replay: replayItemBytes(replayRecordReplay(r.record)),
    };
    const items = readBack(bytes);
    // The actual pin of this side comes from its own root, never from T's expectation.
    const actualPin = invocationPin(items.invocation);
    if (invocationPublications(items.invocation) !== 0) throw new Error("Two selects no publication");
    const explanation = explain(c, items, selectionGraph(selected.selection), index, work.explain);
    return { kind: "success", replay: r.replay, items: { bytes, items }, actualPin, candidates: projectBasis(items.basis, "candidates"), explanation, absent: r.absent };
  } catch (e) {
    const i = interruption(e);
    if (i === null) throw e;
    return { kind: "interrupted", stop: i.kind, message: i.message };
  }
}
