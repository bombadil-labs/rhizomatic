// Store-side program publication lookup and bounded closure resolution: spec/alg2/09-programs.md §6, 11-program-bytes.md §5 and 13-invocations.md §1.
import { GENERATION, PROFILE, type Pointer } from "../assertion.ts";
import { makeRequest } from "../coverage.ts";
import { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "../limits.ts";
import { admitPublication, checkProgram, programImport, programImportCount, publicationContents, refusalWhy } from "../program.ts";
import { standingPublications, type ContainerId, type CoverageSigner, type Store, type StoreColumnConfig } from "../store.ts";
import { makeValue, type ValueType } from "../value.ts";
import { hexOf } from "./offline.ts";

export const PROGRAM_ROLE = "rhizomatic.program", PIN_ROLE = "rhizomatic.program.pin", ENTITY_ROLE = "rhizomatic.program.entity", CBOR_MEDIA = "application/cbor", PIN_MEDIA = "application/octet-stream";
export type ClosureChoice = readonly [readonly bigint[], Uint8Array, Uint8Array, Uint8Array];
export type ClosureResult = { readonly ok: true; readonly choices: readonly ClosureChoice[]; readonly programs: ReadonlyMap<string, Uint8Array> } | { readonly ok: false; readonly reason: string; readonly pin?: Uint8Array; readonly path?: readonly bigint[]; readonly refs?: readonly Uint8Array[]; readonly why?: string };

const BODY_T: ValueType = { kind: "record", fields: [["ref", { kind: "ref" }]] };
export const publicationPointers = (program: Uint8Array, pin: Uint8Array, entity: Uint8Array): Pointer[] => [
  { role: PROGRAM_ROLE, target: { kind: "bytes", media: CBOR_MEDIA, contents: program }, context: null },
  { role: PIN_ROLE, target: { kind: "bytes", media: PIN_MEDIA, contents: pin }, context: null },
  { role: ENTITY_ROLE, target: { kind: "entity", name: entity }, context: null },
];
function fetchBody(store: Store, container: ContainerId, revision: Uint8Array, ref: Uint8Array, limits?: Limits): Uint8Array | null {
  const k = makeValue(BODY_T, [["ref", { kind: "ref", address: ref }]], limits), req = k.ok ? makeRequest({ generation: GENERATION, profile: PROFILE, source: container.source, revision, boundary: container.boundary, cutoffs: [], at: null, index: "body", key: k.value }, limits) : null;
  const ans = req?.ok ? store.query([req.request], { includeBodies: true, ...(limits ? { limits } : {}) })[0] : undefined;
  return ans?.kind === "complete" ? ans.bodies?.[0] ?? null : null;
}
export function resolvePublishedClosure(
  store: Store, container: ContainerId, revision: Uint8Array, rootPin: Uint8Array, publishers: readonly Uint8Array[],
  signer: CoverageSigner, trust: StoreColumnConfig["trust"], chosenRefs: readonly Uint8Array[] = [], limits?: Limits,
): ClosureResult {
  const maxPaths = limits?.callInstances ?? DEFAULT_LIMITS.callInstances, maxDepth = limits?.depth ?? DEFAULT_LIMITS.depth;
  const chosen = new Map(chosenRefs.map((r) => [hexOf(r), r] as const)), used = new Set<string>(), choices: ClosureChoice[] = [], programs = new Map<string, Uint8Array>();
  const cache = new Map<string, { readonly ref: Uint8Array; readonly body: Uint8Array; readonly imports: readonly Uint8Array[] }>();
  let visited = 0;
  const walk = (pin: Uint8Array, path: readonly bigint[]): ClosureResult | null => {
    if (path.length > maxDepth)
      throw ExecutionLimit.mark(new ExecutionLimit(`import path exceeds ${maxDepth} levels (depth)`), "depth", path.length, maxDepth);
    if (++visited > maxPaths)
      throw ExecutionLimit.mark(new ExecutionLimit(`import closure exceeds ${maxPaths} paths (callInstances)`), "callInstances", visited, maxPaths);
    const pinHex = hexOf(pin);
    let node = cache.get(pinHex);
    if (node === undefined) {
      const stood = standingPublications({ store, container, revision, pin, publishers, signer, trust, ...(limits ? { limits } : {}) });
      if (!stood.ok) { const why = refusalWhy(stood); return { ok: false, reason: stood.reason, pin, path, ...(why === undefined ? {} : { why }) }; }
      const all = stood.publications.map((p) => p.ref), picked = all.filter((r) => chosen.has(hexOf(r)));
      if (picked.length > 1) return { ok: false, reason: "ambiguous-publication", pin, path, refs: picked };
      const ref = picked.length === 1 ? (used.add(hexOf(picked[0]!)), picked[0]!) : all.length === 1 ? all[0]! : null;
      if (ref === null) return { ok: false, reason: all.length === 0 ? "no-publication" : "ambiguous-publication", pin, path, ...(all.length > 1 ? { refs: all } : {}) };
      const body = fetchBody(store, container, revision, ref, limits);
      if (body === null) return { ok: false, reason: "missing-body", pin, path, refs: [ref] };
      const admitted = admitPublication(body, ref, pin, limits);
      if (!admitted.ok) return { ok: false, reason: admitted.reason, pin, path, refs: [ref] };
      const program = publicationContents(admitted.publication), checked = checkProgram(program, limits);
      programs.set(pinHex, program);
      cache.set(pinHex, (node = { ref, body, imports: checked.ok ? Array.from({ length: programImportCount(checked.plan) }, (_, i) => programImport(checked.plan, i).pin) : [] }));
    }
    choices.push([path, node.ref, pin, node.body]);
    for (let i = 0; i < node.imports.length; i += 1) { const err = walk(node.imports[i]!, [...path, BigInt(i)]); if (err !== null) return err; }
    return null;
  };
  const err = walk(rootPin, []);
  if (err !== null) return err;
  const unused = [...chosen.entries()].filter(([h]) => !used.has(h)).map(([, r]) => r);
  return unused.length > 0 ? { ok: false, reason: "unused-publication", refs: unused } : { ok: true, choices, programs };
}
