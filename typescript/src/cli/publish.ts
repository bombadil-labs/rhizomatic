// Store-side program publication lookup and closure resolution: spec/alg2/11-program-bytes.md §5 and 22-program-assertions.md.
import { decodeAssertion, GENERATION, PROFILE, sha256, type Pointer } from "../assertion.ts";
import { makeRequest } from "../coverage.ts";
import type { Limits } from "../limits.ts";
import { admitPublication, checkProgram, programImport, programImportCount, publicationContents } from "../program.ts";
import type { ContainerId, Store } from "../store.ts";
import { decodeValue, inspectValue, makeValue, type ValueInput, type ValueType } from "../value.ts";
import { hexOf, sameBytes } from "./offline.ts";

export const PROGRAM_ROLE = "rhizomatic.program", PIN_ROLE = "rhizomatic.program.pin", ENTITY_ROLE = "rhizomatic.program.entity";
export const CBOR_MEDIA = "application/cbor", PIN_MEDIA = "application/octet-stream";
export interface FoundPublication { readonly ref: Uint8Array; readonly author: Uint8Array; readonly body: Uint8Array; readonly program: Uint8Array }
export type ClosureChoice = readonly [readonly bigint[], Uint8Array, Uint8Array, Uint8Array];
export type FindResult = { readonly ok: true; readonly publications: readonly FoundPublication[] } | { readonly ok: false; readonly reason: string; readonly ref?: Uint8Array };
export type ClosureResult = { readonly ok: true; readonly choices: readonly ClosureChoice[]; readonly programs: ReadonlyMap<string, Uint8Array> } | { readonly ok: false; readonly reason: string; readonly pin?: Uint8Array; readonly path?: readonly bigint[]; readonly refs?: readonly Uint8Array[] };

const INC_T: ValueType = { kind: "record", fields: [["context", { kind: "option", of: { kind: "text" } }], ["role", { kind: "text" }], ["target", { kind: "target" }]] };
const PROOF_T: ValueType = { kind: "record", fields: [["ref", { kind: "ref" }]] };
export const publicationPointers = (program: Uint8Array, pin: Uint8Array, entity: Uint8Array): Pointer[] => [
  { role: PROGRAM_ROLE, target: { kind: "bytes", media: CBOR_MEDIA, contents: program }, context: null },
  { role: PIN_ROLE, target: { kind: "bytes", media: PIN_MEDIA, contents: pin }, context: null },
  { role: ENTITY_ROLE, target: { kind: "entity", name: entity }, context: null },
];
function hasAuthorProof(rowsBytes: Uint8Array, author: Uint8Array, limits?: Limits): boolean {
  const dec = decodeValue(rowsBytes, undefined, limits);
  return dec.ok && (inspectValue(dec.value).value as readonly (readonly (readonly [string, ValueInput])[])[]).some((row) => {
    const val = new Map(row).get("value") as readonly (readonly [string, ValueInput])[] | undefined, signer = val ? new Map(val).get("signer") as { kind?: string; key?: Uint8Array } | undefined : undefined;
    return signer?.kind === "key" && signer.key instanceof Uint8Array && sameBytes(signer.key, author);
  });
}
export function findPublications(store: Store, container: ContainerId, revision: Uint8Array, pin: Uint8Array, publishers: readonly Uint8Array[], limits?: Limits): FindResult {
  const base = { generation: GENERATION, profile: PROFILE, source: container.source, revision, boundary: container.boundary, cutoffs: [] as const, at: null };
  const mkReq = (index: "incoming" | "proof", ty: ValueType, val: ValueInput) => { const k = makeValue(ty, val, limits); return k.ok ? makeRequest({ ...base, index, key: k.value }, limits) : null; };
  const incReq = mkReq("incoming", INC_T, [["context", { kind: "none" }], ["role", { kind: "text", value: PIN_ROLE }], ["target", { kind: "bytes", media: PIN_MEDIA, contents: pin }]]);
  if (!incReq?.ok) return { ok: false, reason: "invalid-request" };
  const [inc] = store.query([incReq.request], { includeBodies: true, ...(limits ? { limits } : {}) });
  if (inc?.kind !== "complete") return { ok: false, reason: "missing-revision" };
  const cands = (inc.bodies ?? []).flatMap((body) => { const ref = sha256(body), dec = decodeAssertion(body, ref, limits); return dec.ok && publishers.some((k) => sameBytes(k, dec.body.author)) ? [{ ref, author: dec.body.author, body }] : []; });
  if (!cands.length) return { ok: true, publications: [] };
  const proofs = store.query(cands.map((c) => { const r = mkReq("proof", PROOF_T, [["ref", { kind: "ref", address: c.ref }]]); if (!r?.ok) throw new Error("invalid proof request"); return r.request; }), limits ? { limits } : undefined);
  const publications: FoundPublication[] = [];
  for (let i = 0; i < cands.length; i += 1) {
    const ans = proofs[i], c = cands[i]!;
    if (ans?.kind !== "complete" || !hasAuthorProof(ans.rows, c.author, limits)) continue;
    const admitted = admitPublication(c.body, c.ref, pin, limits);
    if (!admitted.ok) return { ok: false, reason: admitted.reason, ref: c.ref };
    publications.push({ ...c, program: publicationContents(admitted.publication) });
  }
  return { ok: true, publications };
}
export function resolvePublishedClosure(store: Store, container: ContainerId, revision: Uint8Array, rootPin: Uint8Array, publishers: readonly Uint8Array[], rootPubRef?: Uint8Array, limits?: Limits): ClosureResult {
  const choices: ClosureChoice[] = [], programs = new Map<string, Uint8Array>(), resolved = new Map<string, FoundPublication>(), active = new Set<string>();
  const walk = (pin: Uint8Array, path: readonly bigint[]): ClosureResult | null => {
    const pinHex = hexOf(pin); if (active.has(pinHex)) return null;
    let pub = resolved.get(pinHex);
    if (pub === undefined) {
      const found = findPublications(store, container, revision, pin, publishers, limits);
      if (!found.ok) return { ok: false, reason: found.reason, pin, path, ...(found.ref ? { refs: [found.ref] } : {}) };
      const isRoot = path.length === 0 && rootPubRef !== undefined, list = isRoot ? found.publications.filter((p) => sameBytes(p.ref, rootPubRef)) : found.publications;
      if (list.length !== 1) return { ok: false, reason: list.length === 0 ? (isRoot ? "publication-not-found" : "no-publication") : "ambiguous-publication", pin, path, ...(list.length > 1 ? { refs: list.map((p) => p.ref) } : isRoot ? { refs: [rootPubRef] } : {}) };
      pub = list[0]!; resolved.set(pinHex, pub); programs.set(pinHex, pub.program);
    }
    choices.push([path, pub.ref, pin, pub.body]);
    const checked = checkProgram(pub.program, limits); if (!checked.ok) return null;
    active.add(pinHex);
    for (let i = 0; i < programImportCount(checked.plan); i += 1) { const err = walk(programImport(checked.plan, i).pin, [...path, BigInt(i)]); if (err !== null) return err; }
    active.delete(pinHex); return null;
  };
  return walk(rootPin, []) ?? { ok: true, choices, programs };
}
