// Store-side runner for fixed program-gathering, publication-lookup and standing queries: spec/alg2/08-discovery.md §§4, 6, 11-program-bytes.md §5 and 22-program-assertions.md.
import { readFileSync } from "node:fs";
import { GENERATION, PROFILE, type Pointer, type Target } from "../assertion.ts";
import { freshBudget, type Limits } from "../budget.ts";
import { checkProgramBytes, runObservedIn, runResult } from "../program.ts";
import { assembleProgram, PIN_MEDIA, progBytes, type AssembleResult } from "../program/assemble.ts";
import { makeRequest, responseType, type IndexName, type Request } from "../request.ts";
import { equal } from "../restricted.ts";
import { runStanding, type DecidedPair } from "../standing.ts";
import { decodeValue } from "../value/bytes.ts";
import { makeValueIn } from "../value/construct.ts";
import { inspectValue } from "../value/inspect.ts";
import type { Value, ValueInput, ValueType } from "../value/rep.ts";
import { storeColumn, type CoverageSigner, type StoreColumnConfig } from "./column.ts";
import type { ContainerId, Store } from "./index.ts";
import { refusalWhy, withWhy } from "../why.ts";

interface StoreRun { readonly store: Store; readonly container: ContainerId; readonly revision: Uint8Array; readonly signer: CoverageSigner; readonly trust: StoreColumnConfig["trust"]; readonly name?: string; readonly limits?: Limits }
export interface GatherProgramInput extends StoreRun { readonly program: string | Uint8Array; readonly authors: readonly Uint8Array[]; readonly gatherBytes?: Uint8Array }
export interface StandingPublicationsInput extends StoreRun { readonly pin: Uint8Array; readonly publishers: readonly Uint8Array[]; readonly publishedBytes?: Uint8Array }
export interface StandingQueryInput { readonly store: Store; readonly container: ContainerId; readonly revision: Uint8Array; readonly authors?: readonly Uint8Array[]; readonly refs?: readonly Uint8Array[]; readonly all?: boolean; readonly limits?: Limits }
export interface StandingAssertion { readonly ref: Uint8Array; readonly author: Uint8Array; readonly authored: bigint | null; readonly pointers: readonly Pointer[] }
export type StandingResult = { readonly ok: true; readonly existing: readonly Uint8Array[]; readonly standing: readonly StandingAssertion[]; readonly suppressors: ReadonlyMap<string, readonly Uint8Array[]> } | { readonly ok: false; readonly reason: string };
let shippedGather: Uint8Array | null = null, shippedPublished: Uint8Array | null = null;
export const gatherProgramBytes = (): Uint8Array => (shippedGather ??= new Uint8Array(readFileSync(new URL("../../../programs/gather.cbor", import.meta.url))));
export const publishedProgramBytes = (): Uint8Array => (shippedPublished ??= new Uint8Array(readFileSync(new URL("../../../programs/published.cbor", import.meta.url))));
function runIndexed(input: StoreRun, bytes: Uint8Array, args: readonly (readonly [string, Value])[], output: string) {
  const budget = freshBudget(input.limits), checked = checkProgramBytes(bytes, budget);
  if (!checked.ok) return { ok: false as const, reason: checked.reason, ...("site" in checked ? { site: checked.site } : {}) };
  const col = storeColumn(input.store, { name: input.name ?? "program", source: input.container.source, revision: input.revision, boundary: input.container.boundary, trust: input.trust, ...(input.limits === undefined ? {} : { limits: input.limits }) }, input.signer);
  const run = runObservedIn(checked.plan, args, [output], [], "answer", null, [col], [["s", [0]]], [], () => true, budget);
  return run.ok ? { ok: true as const, value: runResult(run.run, 0).value } : { ok: false as const, reason: run.reason, site: run.site };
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

type Rows = readonly (readonly (readonly [string, ValueInput])[])[];
const hexKey = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const valMap = (r: Rows[number]) => new Map(new Map(r).get("value") as Rows[number]);
const REF_REC: ValueType = { kind: "record", fields: [["ref", { kind: "ref" }]] }, INC_REC: ValueType = { kind: "record", fields: [["role", { kind: "text" }], ["target", { kind: "target" }]] };
// Additive revisions guarantee a verified author proof at rev r stays valid for every revision >= r in the same store.
const verifiedProofs = new WeakMap<Store, Map<string, number>>();
/** Evaluates standing under chapter 08 §4 (same-author signed `negates`) via store indexes and `runStanding`. */
export function storeStanding(input: StandingQueryInput): StandingResult {
  const budget = freshBudget(input.limits), qOpts = { allowBatch: true, ...(input.limits ? { limits: input.limits } : {}) };
  const query = (index: IndexName, keyType: ValueType, keys: readonly ValueInput[]): Rows[] | null => {
    if (keys.length === 0) return [];
    const reqs: Request[] = [];
    for (const kv of keys) { const k = makeValueIn(keyType, kv, budget), q = k.ok ? makeRequest({ generation: GENERATION, profile: PROFILE, source: input.container.source, revision: input.revision, boundary: input.container.boundary, cutoffs: [], at: null, index, key: k.value }, budget.limits) : null; if (!q?.ok) return null; reqs.push(q.request); }
    const answers = input.store.query(reqs, qOpts), out: Rows[] = [];
    for (let i = 0; i < answers.length; i += 1) { const a = answers[i], d = a?.kind === "complete" ? decodeValue(a.rows, responseType(reqs[i]!), budget.limits) : null; if (!d?.ok) return null; out.push(inspectValue(d.value).value as Rows); }
    return out;
  };
  type Hdr = { readonly ref: Uint8Array; readonly author: Uint8Array; readonly authored: bigint | null };
  const headers = new Map<string, Hdr | null>(), seeds: Uint8Array[] = [], seedSet = new Set<string>();
  const addHdr = (row: Rows[number], asSeed: boolean): Hdr => {
    const v = valMap(row), ref = (v.get("ref") as { address: Uint8Array }).address, au = v.get("authored") as { kind: "none" } | { kind: "some"; value: { microseconds: bigint } };
    const h: Hdr = { ref, author: (v.get("author") as { key: Uint8Array }).key, authored: au.kind === "none" ? null : au.value.microseconds }, k = hexKey(ref);
    headers.set(k, h); if (asSeed && !seedSet.has(k)) { seedSet.add(k); seeds.push(ref); } return h;
  };
  for (const b of [
    query("author", { kind: "record", fields: [["author", { kind: "key" }]] }, (input.authors ?? []).map((k) => [["author", { kind: "key", key: k }]])),
    query("body", REF_REC, (input.refs ?? []).map((r) => [["ref", { kind: "ref", address: r }]])),
    query("all", { kind: "record", fields: [] }, input.all ? [[]] : []),
  ]) { if (b === null) return { ok: false, reason: "incomplete" }; for (const rows of b) for (const r of rows) addHdr(r, true); }
  if (seeds.length === 0) return { ok: true, existing: [], standing: [], suppressors: new Map() };
  const head = input.store.head(input.container), atRev = head !== null && equal(head.revision, input.revision) ? head.rev : null;
  const cKey = `${hexKey(input.container.source)}:${hexKey(input.container.boundary)}:`, signed = new Map<string, boolean>(), storeCache = verifiedProofs.get(input.store) ?? (verifiedProofs.set(input.store, new Map()), verifiedProofs.get(input.store)!);
  const incInit = query("incoming", INC_REC, seeds.map((r) => [["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: r }]])), seedsVal = makeValueIn({ kind: "set", of: REF_REC }, seeds.map((r) => [["ref", { kind: "ref", address: r }]]), budget);
  if (incInit === null || !seedsVal.ok) return { ok: false, reason: incInit === null ? "incomplete" : "invalid-query" };
  const incMap = new Map<string, Rows>(seeds.map((r, i) => [hexKey(r), incInit[i]!] as const));
  const hdrOf = (ref: Uint8Array): Hdr | null | undefined => { const k = hexKey(ref); if (headers.has(k)) return headers.get(k); const g = query("body", REF_REC, [[["ref", { kind: "ref", address: ref }]]]); return g === null ? undefined : g[0]!.length > 0 ? addHdr(g[0]![0]!, false) : (headers.set(k, null), null); };
  const isSignedBy = (ref: Uint8Array, author: Uint8Array): boolean | null => {
    const k = `${hexKey(ref)}:${hexKey(author)}`, pk = `${cKey}${k}`;
    if (signed.has(k)) return signed.get(k)!; if (atRev !== null && (storeCache.get(pk) ?? Infinity) <= atRev) return true;
    const g = query("proof", REF_REC, [[["ref", { kind: "ref", address: ref }]]]); if (g === null) return null;
    const ok = g[0]!.some((r) => equal((valMap(r).get("signer") as { key: Uint8Array }).key, author));
    signed.set(k, ok); if (ok && atRev !== null && storeCache.size < 65_536) storeCache.set(pk, Math.min(storeCache.get(pk) ?? atRev, atRev)); return ok;
  };
  const judged = runStanding(seedsVal.value, (target): readonly DecidedPair[] | null => {
    const inc = incMap.get(hexKey(target)) ?? query("incoming", INC_REC, [[["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: target }]]])?.[0], tgt = inc === undefined ? undefined : hdrOf(target);
    if (inc === undefined || tgt === undefined) return null;
    const seen = new Set<string>(), pairs: DecidedPair[] = [];
    for (const r of inc) {
      const src = (valMap(r).get("ref") as { address: Uint8Array }).address, sk = hexKey(src); if (seen.has(sk)) continue; seen.add(sk);
      const sh = hdrOf(src); if (sh === undefined) return null;
      const ok = sh !== null && tgt !== null && equal(sh.author, tgt.author) ? isSignedBy(src, sh.author) : false; if (ok === null) return null;
      pairs.push({ source: src, disposition: ok ? "suppress" : "ignore" });
    }
    return pairs;
  }, budget);
  if (!judged.ok) return { ok: false, reason: judged.reason };
  const suppressors = new Map<string, readonly Uint8Array[]>();
  for (const r of inspectValue(judged.judged.causes).value as Rows) { const f = new Map(r), sups = (f.get("suppressors") as readonly { address: Uint8Array }[]).map((x) => x.address); if (sups.length > 0) suppressors.set(hexKey((f.get("target") as { address: Uint8Array }).address), sups); }
  const survRefs = (inspectValue(judged.judged.survivors).value as Rows).map((r) => (new Map(r).get("ref") as { address: Uint8Array }).address), ptrBatches = query("pointers", REF_REC, survRefs.map((r) => [["ref", { kind: "ref", address: r }]]));
  if (ptrBatches === null) return { ok: false, reason: "incomplete" };
  const standing: StandingAssertion[] = survRefs.map((ref, i) => {
    const h = headers.get(hexKey(ref))!, rows = ptrBatches[i]!.map((pr) => { const v = valMap(pr), ctx = v.get("context") as { kind: "none" } | { kind: "some"; value: { value: string } }; return { pos: (v.get("position") as { numerator: bigint }).numerator, ptr: { role: (v.get("role") as { value: string }).value, target: v.get("target") as Target, context: ctx.kind === "none" ? null : ctx.value.value } satisfies Pointer }; }).sort((a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : 0));
    return { ref, author: h.author, authored: h.authored, pointers: rows.map((x) => x.ptr) };
  });
  return { ok: true, existing: seeds, standing, suppressors };
}
