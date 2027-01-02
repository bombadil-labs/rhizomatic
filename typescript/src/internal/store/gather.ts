// Store-side program gathering, publication lookup and standing queries: spec/alg2/08-discovery.md §§4, 6, 11-program-bytes.md §5, 22-program-assertions.md.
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
import { localQueryRows, type ContainerId, type Store } from "./index.ts";
import { refusalWhy, withWhy } from "../why.ts";

interface StoreRun { readonly store: Store; readonly container: ContainerId; readonly revision: Uint8Array; readonly signer: CoverageSigner; readonly trust: StoreColumnConfig["trust"]; readonly name?: string; readonly limits?: Limits }
export interface GatherProgramInput extends StoreRun { readonly program: string | Uint8Array; readonly authors: readonly Uint8Array[]; readonly gatherBytes?: Uint8Array }
export interface StandingPublicationsInput extends StoreRun { readonly pin: Uint8Array; readonly publishers: readonly Uint8Array[]; readonly publishedBytes?: Uint8Array }
export interface StandingQueryInput {
  readonly store: Store; readonly container: ContainerId; readonly revision: Uint8Array; readonly all?: boolean; readonly limits?: Limits | undefined;
  readonly authors?: readonly Uint8Array[]; readonly refs?: readonly Uint8Array[]; readonly checkSigned?: readonly Uint8Array[];
}
export interface StandingAssertion {
  readonly ref: Uint8Array; readonly author: Uint8Array; readonly authored: bigint | null; readonly pointers: readonly Pointer[];
}
export type StandingResult = { readonly ok: false; readonly reason: string } | {
  readonly ok: true; readonly existing: readonly Uint8Array[]; readonly standing: readonly StandingAssertion[];
  readonly suppressors: ReadonlyMap<string, readonly Uint8Array[]>; readonly signed?: ReadonlySet<string>;
};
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

type Rows = readonly (readonly (readonly [string, ValueInput])[])[];
const hexKey = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const valMap = (r: Rows[number]) => new Map(new Map(r).get("value") as Rows[number]);
const mkRef = (r: Uint8Array): ValueInput => [["ref", { kind: "ref", address: r }]];
const REF_T: ValueType = { kind: "record", fields: [["ref", { kind: "ref" }]] };
const addr = (m: Map<string, ValueInput>, k = "ref"): Uint8Array => (m.get(k) as { address: Uint8Array }).address;
/** Evaluates standing under chapter 08 §4 (same-author signed `negates`) via store indexes and `runStanding`. */
export function storeStanding(input: StandingQueryInput): StandingResult {
  const limits = input.limits, budget = freshBudget(limits);
  const qOpts = { allowBatch: true, ...(limits === undefined ? {} : { limits }) };
  const base = { generation: GENERATION, profile: PROFILE, source: input.container.source, revision: input.revision, boundary: input.container.boundary };
  const query = (index: IndexName, keyType: ValueType, keys: readonly ValueInput[]): Rows[] | null => {
    if (keys.length === 0) return [];
    const reqs: Request[] = [], out: Rows[] = [];
    for (const kv of keys) {
      const k = makeValueIn(keyType, kv, budget), q = k.ok ? makeRequest({ ...base, cutoffs: [], at: null, index, key: k.value }, budget.limits) : null;
      if (!q?.ok) return null; reqs.push(q.request);
    }
    // Default limits only: what construction and sizing accept, a default decode also accepts. Other limits keep the decoder's own stops.
    const direct = limits === undefined ? localQueryRows(input.store) : undefined;
    if (direct !== undefined) {
      for (const a of direct(reqs, qOpts)) { if (a.kind !== "complete") return null; out.push(a.rows as Rows); }
      return out;
    }
    for (const [i, a] of input.store.query(reqs, qOpts).entries()) {
      const d = a.kind === "complete" ? decodeValue(a.rows, responseType(reqs[i]!), budget.limits) : null;
      if (!d?.ok) return null; out.push(inspectValue(d.value).value as Rows);
    }
    return out;
  };
  type Hdr = { readonly ref: Uint8Array; readonly author: Uint8Array; readonly authored: bigint | null };
  const headers = new Map<string, Hdr | null>(), seeds: Uint8Array[] = [], seedSet = new Set<string>(), signed = new Map<string, boolean>();
  const addHdr = (row: Rows[number], asSeed: boolean): Hdr => {
    const v = valMap(row), ref = addr(v), k = hexKey(ref), au = v.get("authored") as { kind: "none" } | { kind: "some"; value: { microseconds: bigint } };
    const h: Hdr = { ref, author: (v.get("author") as { key: Uint8Array }).key, authored: au.kind === "none" ? null : au.value.microseconds };
    headers.set(k, h); if (asSeed && !seedSet.has(k)) { seedSet.add(k); seeds.push(ref); } return h;
  };
  for (const b of [
    query("author", { kind: "record", fields: [["author", { kind: "key" }]] }, (input.authors ?? []).map((k) => [["author", { kind: "key", key: k }]])),
    query("body", REF_T, (input.refs ?? []).map(mkRef)), query("all", { kind: "record", fields: [] }, input.all ? [[]] : []),
  ]) { if (b === null) return { ok: false, reason: "incomplete" }; for (const rows of b) for (const r of rows) addHdr(r, true); }
  if (seeds.length === 0) return { ok: true, existing: [], standing: [], suppressors: new Map(), ...(input.checkSigned ? { signed: new Set() } : {}) };
  const sVal = makeValueIn({ kind: "set", of: REF_T }, seeds.map(mkRef), budget); if (!sVal.ok) return { ok: false, reason: "invalid-query" };
  const hdrOf = (ref: Uint8Array): Hdr | null | undefined => {
    const k = hexKey(ref); if (headers.has(k)) return headers.get(k);
    const g = query("body", REF_T, [mkRef(ref)]); return g === null ? undefined : g[0]!.length > 0 ? addHdr(g[0]![0]!, false) : (headers.set(k, null), null);
  };
  const isSignedBy = (ref: Uint8Array, author: Uint8Array): boolean | null => {
    const k = `${hexKey(ref)}:${hexKey(author)}`; if (signed.has(k)) return signed.get(k)!;
    const g = query("proof", REF_T, [mkRef(ref)]); if (g === null) return null;
    const ok = g[0]!.some((r) => equal((valMap(r).get("signer") as { key: Uint8Array }).key, author)); signed.set(k, ok); return ok;
  };
  const incT: ValueType = { kind: "record", fields: [["role", { kind: "text" }], ["target", { kind: "target" }]] };
  const judged = runStanding(sVal.value, (target): readonly DecidedPair[] | null => {
    const inc = query("incoming", incT, [[["role", { kind: "text", value: "negates" }], ["target", { kind: "ref", address: target }]]])?.[0];
    const tgt = inc === undefined ? undefined : hdrOf(target); if (inc === undefined || tgt === undefined) return null;
    const seen = new Set<string>(), pairs: DecidedPair[] = [];
    for (const r of inc) {
      const src = addr(valMap(r)), sk = hexKey(src); if (seen.has(sk)) continue; seen.add(sk);
      const sh = hdrOf(src); if (sh === undefined) return null;
      const ok = sh !== null && tgt !== null && equal(sh.author, tgt.author) ? isSignedBy(src, sh.author) : false; if (ok === null) return null;
      pairs.push({ source: src, disposition: ok ? "suppress" : "ignore" });
    }
    return pairs;
  }, budget);
  if (!judged.ok) return { ok: false, reason: judged.reason };
  const signedOut = input.checkSigned ? new Set<string>() : undefined, suppressors = new Map<string, readonly Uint8Array[]>();
  for (const ref of input.checkSigned ?? []) {
    const k = hexKey(ref), h = headers.get(k), ok = h ? isSignedBy(ref, h.author) : false;
    if (ok === null) return { ok: false, reason: "incomplete" }; if (ok) signedOut!.add(k);
  }
  for (const r of inspectValue(judged.judged.causes).value as Rows) {
    const f = new Map(r), sups = (f.get("suppressors") as readonly { address: Uint8Array }[]).map((x) => x.address);
    if (sups.length > 0) suppressors.set(hexKey(addr(f, "target")), sups);
  }
  const survRefs = (inspectValue(judged.judged.survivors).value as Rows).map((r) => addr(new Map(r)));
  const ptrBatches = query("pointers", REF_T, survRefs.map(mkRef)); if (ptrBatches === null) return { ok: false, reason: "incomplete" };
  const standing: StandingAssertion[] = survRefs.map((ref, i) => {
    const h = headers.get(hexKey(ref))!, rows = ptrBatches[i]!.map((pr) => {
      const v = valMap(pr), ctx = v.get("context") as { kind: "none" } | { kind: "some"; value: { value: string } };
      return { pos: (v.get("position") as { numerator: bigint }).numerator,
        ptr: { role: (v.get("role") as { value: string }).value, target: v.get("target") as Target, context: ctx.kind === "none" ? null : ctx.value.value } };
    }).sort((a, b) => (a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : 0));
    return { ref, author: h.author, authored: h.authored, pointers: rows.map((x) => x.ptr) };
  });
  return { ok: true, existing: seeds, standing, suppressors, ...(signedOut ? { signed: signedOut } : {}) };
}
