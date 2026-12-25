// Store-side runner for the fixed program-gathering and publication-lookup programs: spec/alg2/11-program-bytes.md §5 and 22-program-assertions.md.
import { readFileSync } from "node:fs";
import { freshBudget, type Limits } from "../budget.ts";
import { checkProgramBytes, runObservedIn, runResult } from "../program.ts";
import { assembleProgram, PIN_MEDIA, progBytes, type AssembleResult } from "../program/assemble.ts";
import { makeValueIn } from "../value/construct.ts";
import { inspectValue } from "../value/inspect.ts";
import type { Value, ValueInput } from "../value/rep.ts";
import { storeColumn, type CoverageSigner, type StoreColumnConfig } from "./column.ts";
import type { ContainerId, Store } from "./index.ts";
import { refusalWhy, withWhy } from "../why.ts";

interface StoreRun { readonly store: Store; readonly container: ContainerId; readonly revision: Uint8Array; readonly signer: CoverageSigner; readonly trust: StoreColumnConfig["trust"]; readonly name?: string; readonly limits?: Limits }
export interface GatherProgramInput extends StoreRun { readonly program: string | Uint8Array; readonly authors: readonly Uint8Array[]; readonly gatherBytes?: Uint8Array }
export interface StandingPublicationsInput extends StoreRun { readonly pin: Uint8Array; readonly publishers: readonly Uint8Array[]; readonly publishedBytes?: Uint8Array }
let shippedGather: Uint8Array | null = null, shippedPublished: Uint8Array | null = null;
export const gatherProgramBytes = (): Uint8Array => (shippedGather ??= new Uint8Array(readFileSync(new URL("../../../programs/gather.cbor", import.meta.url))));
export const publishedProgramBytes = (): Uint8Array => (shippedPublished ??= new Uint8Array(readFileSync(new URL("../../../programs/published.cbor", import.meta.url))));
function runIndexed(input: StoreRun, bytes: Uint8Array, args: readonly (readonly [string, Value])[], output: string) {
  const budget = freshBudget(input.limits), checked = checkProgramBytes(bytes, budget);
  if (!checked.ok) return { ok: false as const, reason: checked.reason, ...("site" in checked ? { site: checked.site } : {}) };
  const col = storeColumn(input.store, { name: input.name ?? "program", source: input.container.source, revision: input.revision, boundary: input.container.boundary, trust: input.trust, ...(input.limits === undefined ? {} : { limits: input.limits }) }, input.signer);
  const run = runObservedIn(checked.plan, args, [output], [], "answer", null, [col], [["s", [0]]], [], () => true, budget);
  return run.ok ? { ok: true as const, value: runResult(run.run, 0).value } : withWhy({ ok: false as const, reason: run.reason, site: run.site }, refusalWhy(run));
}
export function gatherProgram(input: GatherProgramInput): (AssembleResult | { readonly ok: false; readonly reason: string; readonly message?: string; readonly refs?: readonly string[]; readonly site?: readonly (readonly [string, number])[] }) & { readonly declarations?: Value } {
  const budget = freshBudget(input.limits), prog = progBytes(input.program);
  if (prog === null) return { ok: false, reason: "invalid-declaration", message: "program must be a nonempty string or Uint8Array" };
  const progVal = makeValueIn({ kind: "entity" }, { kind: "entity", name: prog }, budget), authVal = makeValueIn({ kind: "set", of: { kind: "key" } }, input.authors.map((k) => ({ kind: "key", key: k })), budget);
  if (!progVal.ok || !authVal.ok) return { ok: false, reason: "invalid-declaration", message: "invalid gather arguments" };
  const ran = runIndexed(input, input.gatherBytes ?? gatherProgramBytes(), [["program", progVal.value], ["authors", authVal.value]], "declarations");
  if (!ran.ok) return ran;
  const assembled = assembleProgram(ran.value, input.limits);
  return withWhy({ ...assembled, declarations: ran.value }, refusalWhy(assembled));
}
export function standingPublications(input: StandingPublicationsInput): { readonly ok: true; readonly publications: readonly { readonly ref: Uint8Array; readonly author: Uint8Array }[] } | { readonly ok: false; readonly reason: string; readonly site?: readonly (readonly [string, number])[] } {
  const budget = freshBudget(input.limits), pinVal = makeValueIn({ kind: "bytes" }, { kind: "bytes", media: PIN_MEDIA, contents: input.pin }, budget), pubVal = makeValueIn({ kind: "set", of: { kind: "key" } }, input.publishers.map((k) => ({ kind: "key", key: k })), budget);
  if (!pinVal.ok || !pubVal.ok) return { ok: false, reason: "invalid-pin" };
  const ran = runIndexed(input, input.publishedBytes ?? publishedProgramBytes(), [["pin", pinVal.value], ["publishers", pubVal.value]], "publications");
  if (!ran.ok) return ran;
  return { ok: true, publications: (inspectValue(ran.value).value as readonly (readonly (readonly [string, ValueInput])[])[]).map((row) => { const f = new Map(row); return { ref: (f.get("ref") as { address: Uint8Array }).address, author: (f.get("author") as { key: Uint8Array }).key }; }) };
}
