// Store-side runner for the fixed program-gathering program: spec/alg2/22-program-assertions.md.
import { readFileSync } from "node:fs";
import { freshBudget, type Limits } from "../budget.ts";
import { checkProgramBytes, runObservedIn, runResult } from "../program.ts";
import { assembleProgram, progBytes, type AssembleResult } from "../program/assemble.ts";
import { makeValueIn } from "../value/construct.ts";
import type { Value } from "../value/rep.ts";
import { storeColumn, type CoverageSigner, type StoreColumnConfig } from "./column.ts";
import type { ContainerId, Store } from "./index.ts";

export interface GatherProgramInput { readonly store: Store; readonly container: ContainerId; readonly revision: Uint8Array; readonly program: string | Uint8Array; readonly authors: readonly Uint8Array[]; readonly signer: CoverageSigner; readonly trust: StoreColumnConfig["trust"]; readonly name?: string; readonly gatherBytes?: Uint8Array; readonly limits?: Limits }
let shippedGather: Uint8Array | null = null;
export const gatherProgramBytes = (): Uint8Array => (shippedGather ??= new Uint8Array(readFileSync(new URL("../../../programs/gather.cbor", import.meta.url))));
export function gatherProgram(input: GatherProgramInput): (AssembleResult | { readonly ok: false; readonly reason: string; readonly message?: string; readonly refs?: readonly string[]; readonly site?: readonly (readonly [string, number])[] }) & { readonly declarations?: Value } {
  const budget = freshBudget(input.limits), prog = progBytes(input.program);
  if (prog === null) return { ok: false, reason: "invalid-declaration", message: "program must be a nonempty string or Uint8Array" };
  const checked = checkProgramBytes(input.gatherBytes ?? gatherProgramBytes(), budget);
  if (!checked.ok) return "site" in checked ? { ok: false, reason: checked.reason, site: checked.site } : { ok: false, reason: checked.reason };
  const progVal = makeValueIn({ kind: "entity" }, { kind: "entity", name: prog }, budget), authVal = makeValueIn({ kind: "set", of: { kind: "key" } }, input.authors.map((k) => ({ kind: "key", key: k })), budget);
  if (!progVal.ok || !authVal.ok) return { ok: false, reason: "invalid-declaration", message: "invalid gather arguments" };
  const col = storeColumn(input.store, { name: input.name ?? "program", source: input.container.source, revision: input.revision, boundary: input.container.boundary, trust: input.trust, ...(input.limits === undefined ? {} : { limits: input.limits }) }, input.signer);
  const run = runObservedIn(checked.plan, [["program", progVal.value], ["authors", authVal.value]], ["declarations"], [], "answer", null, [col], [["s", [0]]], [], () => true, budget);
  if (!run.ok) return { ok: false, reason: run.reason, site: run.site };
  const declarations = runResult(run.run, 0).value, assembled = assembleProgram(declarations, input.limits);
  return assembled.ok ? { ...assembled, declarations } : assembled;
}
