// Store-side withdrawn-match detection and declarative draft sync: spec/alg2/08-discovery.md §4.
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type KeySigner, type Pointer, type Target } from "../assertion.ts";
import { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "../limits.ts";
import { storeStanding, type ContainerId, type RevisionInfo, type StandingAssertion, type StandingResult, type Store } from "../store.ts";
import { hexOf, safeName, short } from "./offline.ts";
export const RESERVED_ROLE_PREFIX = "rhizomatic.";
export interface PreparedDraft {
  readonly index: number; readonly ref: Uint8Array; readonly refHex: string;
  readonly author: Uint8Array; readonly headRole: string; readonly items: readonly Uint8Array[];
}
export interface WithdrawnMatch { readonly index: number; readonly ref: string; readonly withdrawnBy: readonly string[] }
export interface SyncPlan {
  readonly additions: readonly string[]; readonly revivals: readonly string[];
  readonly withdrawals: readonly { readonly ref: string; readonly role: string; readonly summary: string }[]; readonly items: readonly Uint8Array[];
}
type Signer = KeySigner | { readonly key: Uint8Array; readonly seed: Uint8Array };
type Res<T> = ({ readonly ok: true } & T) | { readonly ok: false; readonly reason: string };
const isReserved = (role: string): boolean => role.startsWith(RESERVED_ROLE_PREFIX);
const isWithdrawal = (a: StandingAssertion): boolean => a.pointers[0]?.role === "negates" && a.pointers[0].target.kind === "ref";
const fmtT = (t: Target): string => t.kind === "bool" || t.kind === "text" ? String(t.value).slice(0, 32)
  : t.kind === "number" ? (t.denominator === 1n ? `${t.numerator}` : `${t.numerator}/${t.denominator}`)
  : t.kind === "entity" ? hexOf(t.name).slice(0, 12) : t.kind === "ref" || t.kind === "key" ? short(t.kind === "ref" ? t.address : t.key) : t.kind;
const shortSummary = (ps: readonly Pointer[]): string => ps.map((p) => `${p.role}=${fmtT(p.target)}`).join(", ").slice(0, 96);
function negBody(targetHex: string, signer: Signer) {
  const ptrs = [{ role: "negates", target: { kind: "ref" as const, address: Uint8Array.from(Buffer.from(targetHex, "hex")) }, context: null }];
  const e = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: signer.key, authored: null, lower: null, upper: null, pointers: ptrs });
  if (!e.ok) throw new Error(`withdrawal encoding failed (${e.reason})`); return { refHex: hexOf(e.ref), bytes: e.bytes };
}
const signOwn = (b: Uint8Array, s: Signer) => {
  const r = signAssertion(b, "author", "sign" in s ? s : s.seed);
  if (!r.ok) throw new Error(r.reason); return r.proof;
};
function checkImportBudget(items: readonly Uint8Array[], limits?: Limits): void {
  const lim = { ...DEFAULT_LIMITS, ...limits }; let oct = 0;
  if (items.length > lim.candidates)
    throw ExecutionLimit.mark(new ExecutionLimit(`run exceeds ${lim.candidates} candidates`), "candidates", items.length, lim.candidates);
  for (const b of items) {
    if (b.length > lim.itemOctets)
      throw ExecutionLimit.mark(new ExecutionLimit(`member exceeds ${lim.itemOctets} octets`), "itemOctets", b.length, lim.itemOctets);
    if ((oct += b.length) > lim.suppliedOctets)
      throw ExecutionLimit.mark(new ExecutionLimit(`run exceeds ${lim.suppliedOctets} supplied octets`), "suppliedOctets", oct, lim.suppliedOctets);
  }
}
export function findWithdrawnMatches(
  store: Store, container: ContainerId, head: RevisionInfo | null, drafts: readonly PreparedDraft[],
): Res<{ readonly matches: readonly WithdrawnMatch[] }> {
  if (head === null || drafts.length === 0) return { ok: true, matches: [] };
  const res = storeStanding({ store, container, revision: head.revision, refs: drafts.map((d) => d.ref) }), out: WithdrawnMatch[] = [];
  if (!res.ok) return { ok: false, reason: res.reason };
  for (const d of drafts) { const s = res.suppressors.get(d.refHex); if (s?.length) out.push({ index: d.index, ref: d.refHex, withdrawnBy: s.map(hexOf) }); }
  return { ok: true, matches: out };
}
export function planSync(
  store: Store, container: ContainerId, head: RevisionInfo | null, drafts: readonly PreparedDraft[], authorSigner: Signer, allowMass: boolean, limits?: Limits,
): Res<{ readonly plan: SyncPlan }> {
  if (drafts.length === 0 && !allowMass) return { ok: false, reason: "refusing sync on empty draft file (pass --allow-mass-withdrawal to proceed)" };
  const uniqueDrafts: PreparedDraft[] = [], fileRefs = new Set<string>();
  for (const d of drafts) {
    if (isReserved(d.headRole)) return { ok: false, reason: `draft[${d.index}] has reserved head role ${safeName(d.headRole)}; use author/publish for those` };
    if (d.headRole === "negates") return { ok: false, reason: `draft[${d.index}] has head role "negates"; --sync manages withdrawals automatically` };
    if (!fileRefs.has(d.refHex)) { fileRefs.add(d.refHex); uniqueDrafts.push(d); }
  }
  const st: StandingResult = head === null
    ? { ok: true, existing: [], standing: [], suppressors: new Map(), signed: new Set() }
    : storeStanding({ store, container, revision: head.revision, authors: [authorSigner.key], checkSigned: uniqueDrafts.map((d) => d.ref), limits });
  if (!st.ok) return { ok: false, reason: `standing check refused (${st.reason})` };
  const existing = new Set(st.existing.map(hexOf)), suppressors = st.suppressors, signed = st.signed ?? new Set<string>();
  const standingOwn = st.standing.filter((a) => !isWithdrawal(a) && !isReserved(a.pointers[0]?.role ?? ""));
  const toWithdraw = standingOwn.filter((a) => !fileRefs.has(hexOf(a.ref)));
  const gone = toWithdraw.length, own = standingOwn.length;
  if (!allowMass && ((gone >= 2 && gone * 2 >= own) || (gone > 10 && gone * 5 > own))) {
    const msg = `would withdraw ${toWithdraw.length} of ${standingOwn.length} standing assertion(s) by ${short(authorSigner.key)}`;
    const fix = "an edited assertion counts as withdrawn; read the plan with --dry-run, then pass --allow-mass-withdrawal";
    return { ok: false, reason: `refusing mass withdrawal: ${msg} (${fix})` };
  }
  const additions: string[] = [], revivals: string[] = [], items: Uint8Array[] = [];
  const withdrawals = toWithdraw.map((a) => ({ ref: hexOf(a.ref), role: a.pointers[0]?.role ?? "", summary: shortSummary(a.pointers) }));
  const doneNeg = new Set<string>(), doneRev = new Set<string>(), queue: { readonly op: "neg" | "rev"; readonly ref: string }[] = [];
  const enqueue = (op: "neg" | "rev", ref: string) => { const s = op === "neg" ? doneNeg : doneRev; if (!s.has(ref)) { s.add(ref); queue.push({ op, ref }); } };
  for (const d of uniqueDrafts) {
    if (!existing.has(d.refHex)) { additions.push(d.refHex); items.push(...d.items); continue; }
    if (suppressors.get(d.refHex)?.length) { revivals.push(d.refHex); enqueue("rev", d.refHex); }
    if (!signed.has(d.refHex)) items.push(...d.items.slice(1));
  }
  for (const w of withdrawals) enqueue("neg", w.ref);
  while (queue.length > 0) {
    const step = queue.pop()!;
    if (step.op === "rev") { for (const sup of suppressors.get(step.ref) ?? []) enqueue("neg", hexOf(sup)); continue; }
    const w = negBody(step.ref, authorSigner);
    if (!existing.has(w.refHex)) items.push(w.bytes, signOwn(w.bytes, authorSigner));
    else if (suppressors.get(w.refHex)?.length) enqueue("rev", w.refHex); else items.push(signOwn(w.bytes, authorSigner));
  }
  checkImportBudget(items, limits); return { ok: true, plan: { additions, revivals, withdrawals, items } };
}
