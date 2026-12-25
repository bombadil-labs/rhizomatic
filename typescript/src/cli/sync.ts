// Store-side withdrawn-match detection and declarative draft sync: spec/alg2/08-discovery.md §4.
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type Pointer, type Target } from "../assertion.ts";
import { storeStanding, type ContainerId, type RevisionInfo, type StandingAssertion, type Store } from "../store.ts";
import { hexOf, short } from "./offline.ts";

export interface PreparedDraft { readonly index: number; readonly ref: Uint8Array; readonly refHex: string; readonly author: Uint8Array; readonly items: readonly Uint8Array[] }
export interface WithdrawnMatch { readonly index: number; readonly ref: string; readonly withdrawnBy: readonly string[] }
export interface PlannedWithdrawal { readonly ref: string; readonly role: string; readonly summary: string }
export interface SyncPlan { readonly additions: readonly string[]; readonly revivals: readonly string[]; readonly withdrawals: readonly PlannedWithdrawal[]; readonly items: readonly Uint8Array[] }
type Signer = { readonly key: Uint8Array; readonly seed: Uint8Array };

const fromHex = (h: string): Uint8Array => Uint8Array.from(Buffer.from(h, "hex"));
const isWithdrawal = (a: StandingAssertion): boolean => a.pointers.length > 0 && a.pointers[0]!.role === "negates" && a.pointers[0]!.target.kind === "ref";
const shortTarget = (t: Target): string => t.kind === "bool" ? String(t.value) : t.kind === "number" ? (t.denominator === 1n ? String(t.numerator) : `${t.numerator}/${t.denominator}`) : t.kind === "text" ? (t.value.length > 32 ? `${t.value.slice(0, 32)}…` : t.value) : t.kind === "bytes" ? `${t.media}(${t.contents.length}B)` : t.kind === "time" ? `${t.microseconds}us` : t.kind === "entity" ? (t.name.length > 8 ? short(t.name) : hexOf(t.name)) : t.kind === "ref" ? short(t.address) : t.kind === "key" ? short(t.key) : t.kind === "external" ? `${t.scheme}:${t.locator}` : `${short(t.address)}#${t.position}`;
const shortSummary = (ps: readonly Pointer[]): string => { const s = ps.map((p) => `${p.role}=${shortTarget(p.target)}`).join(", "); return s.length > 96 ? `${s.slice(0, 96)}…` : s; };
function encodeNegates(targetHex: string, signer: Signer) {
  const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: signer.key, authored: null, lower: null, upper: null, pointers: [{ role: "negates", target: { kind: "ref", address: fromHex(targetHex) }, context: null }] });
  if (!enc.ok) throw new Error(`withdrawal encoding failed (${enc.reason})`);
  return { refHex: hexOf(enc.ref), bytes: enc.bytes };
}
const signBody = (bytes: Uint8Array, signer: Signer): Uint8Array => { const s = signAssertion(bytes, "author", signer.seed); if (!s.ok) throw new Error(`withdrawal signing failed (${s.reason})`); return s.proof; };

export function findWithdrawnMatches(store: Store, container: ContainerId, head: RevisionInfo | null, drafts: readonly PreparedDraft[]): { readonly ok: true; readonly matches: readonly WithdrawnMatch[] } | { readonly ok: false; readonly reason: string } {
  if (head === null || drafts.length === 0) return { ok: true, matches: [] };
  const res = storeStanding({ store, container, revision: head.revision, refs: drafts.map((d) => d.ref) });
  return res.ok ? { ok: true, matches: drafts.flatMap((d) => { const sups = res.suppressors.get(d.refHex); return sups?.length ? [{ index: d.index, ref: d.refHex, withdrawnBy: sups.map(hexOf) }] : []; }) } : { ok: false, reason: res.reason };
}

export function planSync(store: Store, container: ContainerId, head: RevisionInfo | null, drafts: readonly PreparedDraft[], authorSigner: Signer, allowMass: boolean): { readonly ok: true; readonly plan: SyncPlan } | { readonly ok: false; readonly reason: string } {
  if (drafts.length === 0 && !allowMass) return { ok: false, reason: "refusing sync on empty draft file (pass --allow-mass-withdrawal to withdraw all standing assertions)" };
  const uniqueDrafts: PreparedDraft[] = [], fileRefs = new Set<string>();
  for (const d of drafts) if (!fileRefs.has(d.refHex)) { fileRefs.add(d.refHex); uniqueDrafts.push(d); }
  let existing = new Set<string>(), standingOwn: StandingAssertion[] = [], suppressors: ReadonlyMap<string, readonly Uint8Array[]> = new Map();
  if (head !== null) {
    const st = storeStanding({ store, container, revision: head.revision, authors: [authorSigner.key] });
    if (!st.ok) return { ok: false, reason: `standing check refused (${st.reason})` };
    existing = new Set(st.existing.map(hexOf)); standingOwn = st.standing.filter((a) => !isWithdrawal(a)); suppressors = st.suppressors;
  }
  const toWithdraw = standingOwn.filter((a) => !fileRefs.has(hexOf(a.ref)));
  if (!allowMass && toWithdraw.length > 10 && toWithdraw.length * 5 > standingOwn.length) return { ok: false, reason: `refusing mass withdrawal: would withdraw ${toWithdraw.length} of ${standingOwn.length} standing assertion(s) by ${short(authorSigner.key)} (pass --allow-mass-withdrawal to proceed)` };
  const additions: string[] = [], revivals: string[] = [], items: Uint8Array[] = [], withdrawals: PlannedWithdrawal[] = toWithdraw.map((a) => ({ ref: hexOf(a.ref), role: a.pointers[0]?.role ?? "", summary: shortSummary(a.pointers) }));
  const doneNeg = new Set<string>(), doneRev = new Set<string>(), queue: { readonly op: "neg" | "rev"; readonly ref: string }[] = [];
  const enqueue = (op: "neg" | "rev", ref: string) => { const seen = op === "neg" ? doneNeg : doneRev; if (!seen.has(ref)) { seen.add(ref); queue.push({ op, ref }); } };
  for (const d of uniqueDrafts) { if (!existing.has(d.refHex)) { additions.push(d.refHex); items.push(...d.items); } else if (suppressors.get(d.refHex)?.length) { revivals.push(d.refHex); enqueue("rev", d.refHex); } }
  for (const w of withdrawals) enqueue("neg", w.ref);
  while (queue.length > 0) {
    const step = queue.pop()!;
    if (step.op === "rev") for (const sup of suppressors.get(step.ref) ?? []) enqueue("neg", hexOf(sup));
    else { const w = encodeNegates(step.ref, authorSigner); if (!existing.has(w.refHex)) items.push(w.bytes, signBody(w.bytes, authorSigner)); else if (suppressors.get(w.refHex)?.length) enqueue("rev", w.refHex); else items.push(signBody(w.bytes, authorSigner)); }
  }
  return { ok: true, plan: { additions, revivals, withdrawals, items } };
}
