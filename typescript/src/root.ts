// Authorized root binding of a question: spec/alg2/13-invocations.md §§1–2, 4 and 09-programs.md §4.

import { bindRootFor, compareRootWith, ROOT_LIMITS, RootWork, type BindRootResult, type RootBinding } from "./internal/root.ts";
import type { Assignment, Clock, Decision, Restriction } from "./internal/program.ts";
import type { Cutoff } from "./request.ts";
import type { Selection } from "./publication.ts";
import type { InvocationIdentity } from "./invocation.ts";
import type { Value } from "./value.ts";

export {
  isRootBinding, RootBinding, rootBindingBytes, rootBindingDigest, rootBindingLength, rootBindingSelection, ROOT_LIMITS, RootWork,
  type BindRootResult, type RootLevel, type RootLimits,
} from "./internal/root.ts";

export function bindRoot(
  selection: Selection,
  args: readonly (readonly [name: string, value: Value])[],
  answers: readonly string[],
  candidates: readonly string[],
  level: "answer" | "candidates" | "basis" | "replay",
  batch: boolean,
  clock: Clock,
  table: readonly RootColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  meter: RootWork = new RootWork(),
): BindRootResult {
  return bindRootFor(selection, args, answers, candidates, level, batch, clock, table, assignments, restrictions, decide, meter, ROOT_LIMITS);
}

export function compareRoot(binding: RootBinding, identity: InvocationIdentity, meter: RootWork = new RootWork()): boolean {
  return compareRootWith(binding, identity, meter);
}

export interface RootColumn {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}
